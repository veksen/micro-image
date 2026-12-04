import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:micro_image/micro_image.dart';

const heroSrc = 'https://example.com/hero.jpg';
final encodedSrc = Uri.encodeComponent(heroSrc);

/// Widget tests cannot load network images, so every [MicroImage] here gets
/// an error builder. These tests prove which URL is chosen and how the box is
/// sized, not that an image arrives.
Widget errorBox(BuildContext context, Object error, StackTrace? stack) => const SizedBox();

MicroImage microImage({
  String src = heroSrc,
  double aspectRatio = 4 / 3,
  int? intrinsicWidth,
  String? format,
}) => MicroImage(
  src: src,
  aspectRatio: aspectRatio,
  intrinsicWidth: intrinsicWidth,
  format: format,
  errorBuilder: errorBox,
);

/// Lays [child] out at [width] logical pixels on a display with [dpr].
Widget at({double? width, double dpr = 3, required Widget child}) => MediaQuery(
  data: MediaQueryData(size: const Size(800, 600), devicePixelRatio: dpr),
  child: Directionality(
    textDirection: TextDirection.ltr,
    child: width == null
        ? child
        : Align(
            alignment: Alignment.topLeft,
            child: SizedBox(width: width, child: child),
          ),
  ),
);

String requestedUrl(WidgetTester tester) =>
    (tester.widget<Image>(find.byType(Image)).image as NetworkImage).url;

void main() {
  testWidgets('asks for the ladder width that covers the box', (tester) async {
    await tester.pumpWidget(at(width: 390, child: microImage()));
    expect(
      requestedUrl(tester),
      'http://localhost:4000/cache?image=$encodedSrc&width=1200&format=webp',
    );
  });

  testWidgets('multiplies by the device pixel ratio', (tester) async {
    await tester.pumpWidget(at(width: 390, dpr: 2, child: microImage()));
    expect(requestedUrl(tester), contains('width=800'));
  });

  testWidgets('caps the width at the intrinsic width', (tester) async {
    await tester.pumpWidget(at(width: 390, child: microImage(intrinsicWidth: 900)));
    expect(requestedUrl(tester), contains('width=900'));
  });

  testWidgets('reserves the box from the aspect ratio before anything loads', (tester) async {
    await tester.pumpWidget(at(width: 390, child: microImage(aspectRatio: 3 / 2)));
    expect(tester.getSize(find.byType(MicroImage)), const Size(390, 260));
  });

  testWidgets('falls back to the screen width in an unbounded row', (tester) async {
    // a row passes an unbounded width and the screen's 600 px height; sizing
    // from that height at 16:9 would give a 1067 px box, wider than the screen
    await tester.pumpWidget(
      at(
        child: Row(children: [microImage(aspectRatio: 16 / 9)]),
      ),
    );
    expect(tester.getSize(find.byType(MicroImage)), const Size(800, 450));
    expect(tester.takeException(), isNull);
  });

  testWidgets('treats a zero intrinsic width as unknown', (tester) async {
    await tester.pumpWidget(at(width: 390, child: microImage(intrinsicWidth: 0)));
    expect(requestedUrl(tester), contains('width=1200'));
  });

  testWidgets('fits the box inside a bounded height', (tester) async {
    await tester.pumpWidget(
      at(
        child: Align(
          alignment: Alignment.topLeft,
          child: SizedBox(width: 390, height: 100, child: microImage(aspectRatio: 2)),
        ),
      ),
    );
    // SizedBox makes the constraints tight, so the box is 390x100 and the
    // image fits inside it by BoxFit
    expect(tester.getSize(find.byType(MicroImage)), const Size(390, 100));
  });

  testWidgets('keeps the wider image when the box shrinks', (tester) async {
    await tester.pumpWidget(at(width: 390, child: microImage()));
    expect(requestedUrl(tester), contains('width=1200'));

    await tester.pumpWidget(at(width: 200, child: microImage()));
    expect(requestedUrl(tester), contains('width=1200'));

    await tester.pumpWidget(at(width: 600, child: microImage()));
    expect(requestedUrl(tester), contains('width=1800'));
  });

  testWidgets('starts over for a new source', (tester) async {
    await tester.pumpWidget(at(width: 390, child: microImage()));
    await tester.pumpWidget(
      at(width: 200, child: microImage(src: 'https://example.com/other.jpg')),
    );
    expect(requestedUrl(tester), contains('width=600'));
  });

  testWidgets('reads the proxy, format and quality from the config', (tester) async {
    await tester.pumpWidget(
      at(
        width: 390,
        child: MicroImageConfig(
          cacheProxyUrl: 'https://img.example.com/cache',
          format: 'avif',
          quality: 60,
          child: microImage(),
        ),
      ),
    );
    expect(
      requestedUrl(tester),
      'https://img.example.com/cache?image=$encodedSrc&width=1200&format=avif&quality=60',
    );
  });

  testWidgets('lets one image override the format', (tester) async {
    await tester.pumpWidget(at(width: 390, child: microImage(format: 'original')));
    expect(requestedUrl(tester), contains('format=original'));
  });
}
