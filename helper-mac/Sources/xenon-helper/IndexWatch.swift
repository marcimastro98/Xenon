import Foundation

// The Living Index kept current (IndexHost.swift builds and serves it): FSEvents
// on the roots, a refresh that costs one walk for a burst of events, and the hold
// a running game puts on every walk.
extension IndexHost {
    // FSEvents rather than one watcher per directory: a Mac with a million
    // files would exhaust the descriptor limit long before the index finished.
    // A dropped-event flag from the kernel means the stream lost track, and the
    // only correct response is to rebuild rather than carry on with an index
    // that is quietly wrong.
    static func startWatchers() {
        let paths = rootList as CFArray
        var context = FSEventStreamContext(version: 0, info: nil, retain: nil, release: nil, copyDescription: nil)
        let callback: FSEventStreamCallback = { _, _, count, _, flags, _ in
            var mustRebuild = false
            for i in 0..<count {
                let f = flags[i]
                if f & UInt32(kFSEventStreamEventFlagMustScanSubDirs) != 0 { mustRebuild = true }
                if f & UInt32(kFSEventStreamEventFlagUserDropped) != 0 { mustRebuild = true }
                if f & UInt32(kFSEventStreamEventFlagKernelDropped) != 0 { mustRebuild = true }
            }
            IndexHost.scheduleRefresh(full: mustRebuild)
        }
        guard let stream = FSEventStreamCreate(
            kCFAllocatorDefault, callback, &context, paths,
            FSEventStreamEventId(kFSEventStreamEventIdSinceNow),
            5.0,   // coalesce bursts of churn before waking up
            UInt32(kFSEventStreamCreateFlagNone)
        ) else { return }
        watcherStream = stream
        FSEventStreamSetDispatchQueue(stream, DispatchQueue.global(qos: .utility))
        FSEventStreamStart(stream)
    }

    static var refreshPending = false
    static var lastWalkEnd: CFAbsoluteTime = 0
    static let refreshLock = NSLock()

    // While a game runs the walk stands still, and with it every refresh, since
    // they all go through walk(). Requests keep being answered from what the
    // index holds, on their own thread.
    private static var heldNow = false
    private static let heldLock = NSLock()

    static var isHeld: Bool {
        heldLock.lock(); defer { heldLock.unlock() }
        return heldNow
    }

    static func setHeld(_ on: Bool) {
        heldLock.lock(); heldNow = on; heldLock.unlock()
    }

    static func waitWhileHeld() {
        while isHeld { Thread.sleep(forTimeInterval: 0.5) }
    }

    // Coalesced: a rebuild is expensive and a burst of events must cost one.
    // The index also feeds the disk map, so Library and caches count and their
    // churn never stops: an ordinary change waits until a minute has passed since
    // the last walk (15 s at the least), and a dropped-event rebuild, which must
    // happen, 3 s. Either way the gap is at least five times what the last walk
    // took, so on a large home the walk never runs more than a sixth of the time.
    static var lastWalkTook: CFAbsoluteTime = 0

    static func scheduleRefresh(full: Bool) {
        refreshLock.lock()
        if refreshPending { refreshLock.unlock(); return }
        refreshPending = true
        let sinceLast = CFAbsoluteTimeGetCurrent() - lastWalkEnd
        let gap = max(full ? 0 : 60, lastWalkTook * 5) - sinceLast
        refreshLock.unlock()
        let delay: TimeInterval = max(full ? 3 : 15, gap)
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + delay) {
            let started = CFAbsoluteTimeGetCurrent()
            let (list, capped, cappedRoots) = walk(rootList) { _, _ in }
            index.setEntries(list, capped: capped, cappedRoots: cappedRoots)
            refreshLock.lock()
            lastWalkEnd = CFAbsoluteTimeGetCurrent()
            lastWalkTook = lastWalkEnd - started
            refreshPending = false
            refreshLock.unlock()
        }
    }
}
