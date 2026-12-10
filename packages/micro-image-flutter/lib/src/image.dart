import 'dart:math' as math;

import 'package:flutter/widgets.dart';

import 'config.dart';
import 'ladder.dart';
import 'url.dart';

/// An image served by the micro-image proxy at the width its box needs.
///
/// Flutter lays the widget out before anything is fetched, so the box's width
/// times the device pixel ratio is known exactly. That is rounded up to the
/// proxy's width ladder and requested once. A browser needs `srcset` and
/// `sizes` to make the same choice; here there is nothing to guess.
///
/// [aspectRatio] is required. It reserves the box before the image arrives, so
/// nothing moves when it loads. The proxy has no endpoint that reports a
/// source's size yet, and when it does, asking it costs a round trip before
/// the image can start: about 170 ms on a 4G link, enough to lose to a plain
/// `Image.network` on a small source. Pass the ratio you already know.
class MicroImage extends StatefulWidget {
  /// Shows [src] through the proxy configured by the nearest [MicroImageConfig].
  const MicroImage({
    super.key,
    required this.src,
    required this.aspectRatio,
    this.intrinsicWidth,
    this.format,
    this.quality,
    this.fit = BoxFit.cover,
    this.alignment = Alignment.center,
    this.semanticLabel,
    this.excludeFromSemantics = false,
    this.errorBuilder,
  }) : assert(aspectRatio > 0 && aspectRatio < double.infinity);

  /// The source image's URL. The proxy fetches it; the app never does.
  final String src;

  /// Width divided by height, the box this widget reserves.
  final double aspectRatio;

  /// The source's width in pixels, when known. Caps the widths requested, so
  /// a 900px source is never asked for at 1000. Optional: the proxy never
  /// upscales, so leaving it out costs at most one redundant cache entry. Zero
  /// or less counts as unknown, since a CMS often stores a missing width as 0.
  final int? intrinsicWidth;

  /// Overrides [MicroImageConfig.format] for this image.
  final String? format;

  /// Overrides [MicroImageConfig.quality] for this image.
  final int? quality;

  /// How the image fills its box. See [Image.fit].
  final BoxFit fit;

  /// Where the image sits in its box. See [Image.alignment].
  final AlignmentGeometry alignment;

  /// See [Image.semanticLabel].
  final String? semanticLabel;

  /// See [Image.excludeFromSemantics].
  final bool excludeFromSemantics;

  /// See [Image.errorBuilder].
  final ImageErrorWidgetBuilder? errorBuilder;

  @override
  State<MicroImage> createState() => _MicroImageState();
}

class _MicroImageState extends State<MicroImage> {
  /// The widest rung requested so far for this source. A box that shrinks
  /// keeps it: the larger image is already downloaded and still sharp, and a
  /// narrower one would only add a fetch. The web component's measured
  /// `sizes` only rises for the same reason.
  int _widestRung = 0;

  @override
  void didUpdateWidget(MicroImage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.src != oldWidget.src || widget.intrinsicWidth != oldWidget.intrinsicWidth) {
      _widestRung = 0;
    }
  }

  @override
  Widget build(BuildContext context) {
    final config = MicroImageConfig.maybeOf(context);
    final devicePixelRatio = MediaQuery.devicePixelRatioOf(context);
    final intrinsicWidth = (widget.intrinsicWidth ?? 0) > 0 ? widget.intrinsicWidth : null;

    return LayoutBuilder(
      builder: (context, constraints) {
        final size = _boxSize(context, constraints, widget.aspectRatio);
        final rung = math.max(
          _widestRung,
          ladderRung(size.width * devicePixelRatio, intrinsicWidth),
        );
        _widestRung = rung;

        final url = generateUrl(
          url: config?.cacheProxyUrl ?? MicroImageConfig.defaultCacheProxyUrl,
          src: widget.src,
          width: rung,
          format: widget.format ?? config?.format ?? MicroImageConfig.defaultFormat,
          quality: widget.quality ?? config?.quality,
        );

        return SizedBox.fromSize(
          size: size,
          child: Image.network(
            url,
            fit: widget.fit,
            alignment: widget.alignment,
            semanticLabel: widget.semanticLabel,
            excludeFromSemantics: widget.excludeFromSemantics,
            errorBuilder: widget.errorBuilder,
            // a wider rung replaces the image without a blank frame between
            gaplessPlayback: true,
          ),
        );
      },
    );
  }
}

/// The full available width at [aspectRatio], shrunk to fit a bounded height.
///
/// An unbounded width, as in a [Row] or a horizontal list, falls back to the
/// screen width, as the web component falls back to `100vw`. The screen size
/// is read only then, so other layouts do not rebuild when it changes.
Size _boxSize(BuildContext context, BoxConstraints constraints, double aspectRatio) {
  var width = constraints.hasBoundedWidth ? constraints.maxWidth : MediaQuery.sizeOf(context).width;
  if (constraints.hasBoundedHeight && width / aspectRatio > constraints.maxHeight) {
    width = constraints.maxHeight * aspectRatio;
  }
  return constraints.constrain(Size(width, width / aspectRatio));
}
