import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';

/// The parcel/cube mark used for "Found Item" and as the app logo.
class CubeIcon extends StatelessWidget {
  const CubeIcon({super.key, this.size = 24, this.color, this.filled = true});
  final double size;
  final Color? color;
  final bool filled;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: CustomPaint(size: Size.square(size), painter: _CubePainter(color ?? IconTheme.of(context).color ?? Colors.black, filled)),
      );
}

class _CubePainter extends CustomPainter {
  _CubePainter(this.color, this.filled);
  final Color color;
  final bool filled;

  @override
  void paint(Canvas canvas, Size size) {
    final r = size.width * 0.47;
    final c = size.center(Offset.zero);
    Offset corner(int i) => c + Offset(r * math.sin(i * math.pi / 3), -r * math.cos(i * math.pi / 3));
    final p = [for (var i = 0; i < 6; i++) corner(i)]; // 0 = top, clockwise
    Offset mid(Offset a, Offset b, [double t = 0.5]) => Offset.lerp(a, b, t)!;
    Path poly(List<Offset> o) => Path()..addPolygon(o, true);

    // The tape runs over the lid and a little down the front-right face.
    final tapeA = mid(p[5], p[0], 0.5), tapeB = mid(c, p[1], 0.5);
    final drop = Offset(0, r * 0.32);

    if (!filled) {
      final s = Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = size.width * 0.075
        ..strokeJoin = StrokeJoin.round
        ..strokeCap = StrokeCap.round;
      canvas
        ..drawPath(poly(p), s)
        ..drawLine(c, p[5], s)
        ..drawLine(c, p[1], s)
        ..drawLine(c, p[3], s)
        ..drawLine(tapeA, tapeB, s)
        ..drawLine(tapeB, tapeB + drop, s);
      return;
    }

    // Three solid faces separated by thin gaps, so it works on any background.
    final gap = Paint()
      ..blendMode = BlendMode.clear
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.width * 0.05
      ..strokeCap = StrokeCap.round;
    canvas
      ..saveLayer(Offset.zero & size, Paint())
      ..drawPath(poly(p), Paint()..color = color)
      ..drawLine(c, p[5], gap)
      ..drawLine(c, p[1], gap)
      ..drawLine(c, p[3], gap)
      ..drawLine(tapeA, tapeB, gap)
      ..drawLine(tapeB, tapeB + drop, gap)
      ..restore();
  }

  @override
  bool shouldRepaint(_CubePainter old) => old.color != color || old.filled != filled;
}
