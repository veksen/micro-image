// Flutter spike app: loads each case from bench-server.mjs, times it, posts the result.
//
// Time runs from the start of the case to the moment the image is decoded and
// ready to paint: the ImageStream for the same provider an Image widget would
// use emits its first ImageInfo. Paint follows on the next frame, the same for
// every variant. The timer does not wait on a frame on purpose: two earlier
// runs stalled waiting for a frame that never arrived, for a cause that was not
// identified.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';

const control = 'http://127.0.0.1:7100';

void main() => runApp(const MaterialApp(home: Bench()));

class Bench extends StatefulWidget {
  const Bench({super.key});

  @override
  State<Bench> createState() => _BenchState();
}

class _BenchState extends State<Bench> {
  final http = HttpClient();
  String status = 'starting';

  @override
  void initState() {
    super.initState();
    run();
  }

  Future<dynamic> getJson(String path) async {
    final req = await http.getUrl(Uri.parse('$control$path'));
    final res = await req.close();
    return jsonDecode(await res.transform(utf8.decoder).join());
  }

  Future<void> post(Map<String, dynamic> body) async {
    final req = await http.postUrl(Uri.parse('$control/result'));
    req.headers.contentType = ContentType.json;
    req.write(jsonEncode(body));
    await (await req.close()).drain<void>();
  }

  Future<Map<String, dynamic>> measure(Map<String, dynamic> c) async {
    final stopwatch = Stopwatch()..start();

    final metaUrl = c['metaUrl'] as String?;
    if (metaUrl != null) {
      // The widget cannot size its box until this answers.
      final res = await (await http.getUrl(Uri.parse(metaUrl))).close();
      await res.drain<void>();
    }

    final ImageProvider provider = ResizeImage.resizeIfNeeded(
      c['cacheWidth'] as int?,
      null,
      NetworkImage(c['url'] as String, headers: {'x-case': c['id'] as String}),
    );

    final done = Completer<Map<String, dynamic>>();
    final stream = provider.resolve(ImageConfiguration.empty);
    final listener = ImageStreamListener(
      (info, _) {
        if (done.isCompleted) return;
        final w = info.image.width;
        final h = info.image.height;
        done.complete({
          'readyMs': stopwatch.elapsedMicroseconds / 1000,
          'decodedW': w,
          'decodedH': h,
          'decodedBytes': w * h * 4,
        });
      },
      onError: (e, _) {
        if (!done.isCompleted) done.complete({'error': e.toString()});
      },
    );
    stream.addListener(listener);
    final result = await done.future.timeout(
      const Duration(seconds: 120),
      onTimeout: () => {'error': 'timeout'},
    );
    stream.removeListener(listener);
    return result;
  }

  Future<void> run() async {
    final plan = (await getJson('/plan') as List).cast<Map<String, dynamic>>();
    for (final c in plan) {
      // Every case starts from an empty image cache.
      PaintingBinding.instance.imageCache
        ..clear()
        ..clearLiveImages();
      await Future<void>.delayed(const Duration(milliseconds: 50));

      final result = await measure(c);
      await post({'id': c['id'], ...result});
      if (mounted) setState(() => status = '${c['id']} / ${plan.length}');
    }
    await getJson('/done').catchError((_) => null);
    exit(0);
  }

  @override
  Widget build(BuildContext context) =>
      ColoredBox(color: Colors.black, child: Center(child: Text(status)));
}
