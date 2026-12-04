import 'package:flutter/widgets.dart';

/// Where [MicroImage] widgets below this one fetch their images, and how.
///
/// The Flutter counterpart of the web package's `ImageCacheProvider`. Without
/// one, a [MicroImage] uses the defaults below.
class MicroImageConfig extends InheritedWidget {
  /// Configures every [MicroImage] in [child].
  const MicroImageConfig({
    super.key,
    this.cacheProxyUrl = defaultCacheProxyUrl,
    this.format = defaultFormat,
    this.quality,
    required super.child,
  });

  /// The same default as the web package: a proxy running locally.
  static const defaultCacheProxyUrl = 'http://localhost:4000/cache';

  /// WebP, because Flutter decodes it on every platform. AVIF depends on the
  /// platform decoder, so it is opt-in.
  static const defaultFormat = 'webp';

  /// The proxy's `/cache` endpoint.
  final String cacheProxyUrl;

  /// The `format` every image asks for. `original` keeps the source format.
  final String format;

  /// The `quality` every image asks for. Null leaves it to the proxy.
  final int? quality;

  /// The nearest config above [context], or null when there is none.
  static MicroImageConfig? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<MicroImageConfig>();

  @override
  bool updateShouldNotify(MicroImageConfig oldWidget) =>
      cacheProxyUrl != oldWidget.cacheProxyUrl ||
      format != oldWidget.format ||
      quality != oldWidget.quality;
}
