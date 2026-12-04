/// Builds a URL for the micro-image proxy.
///
/// Mirrors `generateUrl` in
/// `packages/micro-image-image/src/providers/micro-image.ts`. Both are pinned
/// by `packages/micro-image-image/src/vectors.json`: parameters in the order
/// image, width, format, quality, blur, each omitted when null, and the source
/// encoded as `encodeURIComponent` would encode it. `Uri.encodeComponent`
/// leaves the same characters unescaped, which the vectors check.
///
/// The query is concatenated rather than built with `Uri(queryParameters:)`,
/// which form-encodes a space as `+` and would produce a different URL, and so
/// a different proxy cache entry, from the web component.
String generateUrl({
  required String url,
  required String src,
  int? width,
  String? format,
  int? quality,
  int? blur,
}) {
  final params = [
    'image=${Uri.encodeComponent(src)}',
    if (width != null) 'width=$width',
    if (format != null) 'format=$format',
    if (quality != null) 'quality=$quality',
    if (blur != null) 'blur=$blur',
  ];
  return '$url?${params.join('&')}';
}
