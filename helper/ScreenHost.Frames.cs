// Screen mirror: the bitmaps a capture loop draws into, kept for as long as it runs.

using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

namespace XenonHelper;

internal static partial class ScreenHost
{
    // A full-screen bitmap, its Graphics and a JPEG stream made new for every frame were
    // several MB of GDI+ and heap churn per frame at up to 60 frames a second. One set lives
    // as long as the stream: each frame overwrites the capture whole (SourceCopy), and the
    // smaller copy is redrawn whole from it.
    private sealed class FrameBuffers : IDisposable
    {
        public Bitmap Shot { get; }
        public Graphics ShotGraphics { get; }
        public MemoryStream Jpeg { get; } = new();
        private readonly Bitmap? _scaled;
        private readonly Graphics? _scaledGraphics;

        public FrameBuffers(int width, int height, int maxW, int maxH)
        {
            try
            {
                Shot = new Bitmap(width, height, PixelFormat.Format32bppArgb);
                ShotGraphics = Graphics.FromImage(Shot);
                if (width <= maxW && height <= maxH) return;
                var ratio = Math.Min((double)maxW / width, (double)maxH / height);
                _scaled = new Bitmap(Math.Max(1, (int)Math.Round(width * ratio)), Math.Max(1, (int)Math.Round(height * ratio)), PixelFormat.Format32bppArgb);
                _scaledGraphics = Graphics.FromImage(_scaled);
                _scaledGraphics.InterpolationMode = InterpolationMode.Bilinear;
                // Replace, never blend over the previous frame.
                _scaledGraphics.CompositingMode = CompositingMode.SourceCopy;
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        // The frame to encode: the capture itself, or the capture drawn down to the size asked for.
        public Bitmap Output()
        {
            if (_scaled is null || _scaledGraphics is null) return Shot;
            _scaledGraphics.DrawImage(Shot, 0, 0, _scaled.Width, _scaled.Height);
            return _scaled;
        }

        public void Dispose()
        {
            _scaledGraphics?.Dispose();
            _scaled?.Dispose();
            ShotGraphics?.Dispose();
            Shot?.Dispose();
            Jpeg.Dispose();
        }
    }
}
