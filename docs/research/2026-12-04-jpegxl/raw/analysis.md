## Medians across image x width (below 1 favours the left codec)

| target                 | codec  | vs   | cases | bytes, median | bytes, p10-p90 | CPU, median |
| ---------------------- | ------ | ---- | ----- | ------------- | -------------- | ----------- |
| AVIF q50's SSIMULACRA2 | webp   | avif | 26/27 | 1.42x         | 1.31x-1.92x    | 0.28x       |
| AVIF q50's SSIMULACRA2 | jxl-e3 | avif | 27/27 | 1.27x         | 1.08x-1.90x    | 0.14x       |
| AVIF q50's SSIMULACRA2 | jxl-e5 | avif | 27/27 | 1.16x         | 1.03x-1.63x    | 1.11x       |
| AVIF q50's SSIMULACRA2 | jxl-e7 | avif | 27/27 | 1.19x         | 1.02x-1.58x    | 2.22x       |
| AVIF q50's SSIMULACRA2 | jxl-e3 | webp | 26/27 | 0.84x         | 0.77x-1.35x    | 0.55x       |
| AVIF q50's SSIMULACRA2 | jxl-e7 | webp | 26/27 | 0.79x         | 0.65x-1.16x    | 8.41x       |
| AVIF q50's DSSIM       | webp   | avif | 26/27 | 1.45x         | 1.32x-2.13x    | 0.27x       |
| AVIF q50's DSSIM       | jxl-e3 | avif | 27/27 | 1.31x         | 1.10x-2.05x    | 0.14x       |
| AVIF q50's DSSIM       | jxl-e5 | avif | 27/27 | 1.19x         | 1.05x-1.66x    | 1.11x       |
| AVIF q50's DSSIM       | jxl-e7 | avif | 27/27 | 1.21x         | 1.06x-1.57x    | 2.22x       |
| AVIF q50's DSSIM       | jxl-e3 | webp | 26/27 | 0.86x         | 0.78x-1.33x    | 0.55x       |
| AVIF q50's DSSIM       | jxl-e7 | webp | 26/27 | 0.79x         | 0.60x-1.06x    | 8.36x       |
| SSIMULACRA2 70         | webp   | avif | 21/27 | 1.40x         | 1.30x-1.54x    | 0.25x       |
| SSIMULACRA2 70         | jxl-e3 | avif | 25/27 | 1.20x         | 1.04x-1.77x    | 0.14x       |
| SSIMULACRA2 70         | jxl-e5 | avif | 25/27 | 1.11x         | 1.01x-1.59x    | 1.02x       |
| SSIMULACRA2 70         | jxl-e7 | avif | 24/27 | 1.11x         | 1.00x-1.56x    | 2.05x       |
| SSIMULACRA2 70         | jxl-e3 | webp | 23/27 | 0.82x         | 0.74x-1.26x    | 0.50x       |
| SSIMULACRA2 70         | jxl-e7 | webp | 21/27 | 0.80x         | 0.69x-1.14x    | 8.03x       |
| SSIMULACRA2 85         | webp   | avif | 21/27 | 1.42x         | 1.27x-1.94x    | 0.26x       |
| SSIMULACRA2 85         | jxl-e3 | avif | 27/27 | 1.04x         | 0.88x-1.82x    | 0.13x       |
| SSIMULACRA2 85         | jxl-e5 | avif | 27/27 | 1.01x         | 0.85x-1.63x    | 0.85x       |
| SSIMULACRA2 85         | jxl-e7 | avif | 27/27 | 1.01x         | 0.85x-1.58x    | 1.54x       |
| SSIMULACRA2 85         | jxl-e3 | webp | 21/27 | 0.75x         | 0.54x-1.21x    | 0.48x       |
| SSIMULACRA2 85         | jxl-e7 | webp | 21/27 | 0.71x         | 0.53x-1.04x    | 5.66x       |

## Medians by content (photos: 15 cases; text, UI and graphics: 12)

| target                 | content  | codec  | vs   | cases | bytes, median | CPU, median |
| ---------------------- | -------- | ------ | ---- | ----- | ------------- | ----------- |
| AVIF q50's SSIMULACRA2 | photos   | webp   | avif | 14/15 | 1.41x         | 0.28x       |
| AVIF q50's SSIMULACRA2 | graphics | webp   | avif | 12/12 | 1.46x         | 0.26x       |
| AVIF q50's SSIMULACRA2 | photos   | jxl-e3 | avif | 15/15 | 1.15x         | 0.13x       |
| AVIF q50's SSIMULACRA2 | graphics | jxl-e3 | avif | 12/12 | 1.82x         | 0.15x       |
| AVIF q50's SSIMULACRA2 | photos   | jxl-e5 | avif | 15/15 | 1.06x         | 1.02x       |
| AVIF q50's SSIMULACRA2 | graphics | jxl-e5 | avif | 12/12 | 1.48x         | 1.25x       |
| AVIF q50's SSIMULACRA2 | photos   | jxl-e7 | avif | 15/15 | 1.06x         | 2.16x       |
| AVIF q50's SSIMULACRA2 | graphics | jxl-e7 | avif | 12/12 | 1.44x         | 2.46x       |
| AVIF q50's SSIMULACRA2 | photos   | jxl-e3 | webp | 14/15 | 0.81x         | 0.48x       |
| AVIF q50's SSIMULACRA2 | graphics | jxl-e3 | webp | 12/12 | 1.31x         | 0.61x       |
| AVIF q50's SSIMULACRA2 | photos   | jxl-e7 | webp | 14/15 | 0.75x         | 7.88x       |
| AVIF q50's SSIMULACRA2 | graphics | jxl-e7 | webp | 12/12 | 1.00x         | 10.27x      |
| AVIF q50's DSSIM       | photos   | webp   | avif | 14/15 | 1.39x         | 0.28x       |
| AVIF q50's DSSIM       | graphics | webp   | avif | 12/12 | 1.60x         | 0.25x       |
| AVIF q50's DSSIM       | photos   | jxl-e3 | avif | 15/15 | 1.19x         | 0.13x       |
| AVIF q50's DSSIM       | graphics | jxl-e3 | avif | 12/12 | 1.95x         | 0.16x       |
| AVIF q50's DSSIM       | photos   | jxl-e5 | avif | 15/15 | 1.08x         | 1.02x       |
| AVIF q50's DSSIM       | graphics | jxl-e5 | avif | 12/12 | 1.52x         | 1.25x       |
| AVIF q50's DSSIM       | photos   | jxl-e7 | avif | 15/15 | 1.07x         | 2.10x       |
| AVIF q50's DSSIM       | graphics | jxl-e7 | avif | 12/12 | 1.49x         | 2.46x       |
| AVIF q50's DSSIM       | photos   | jxl-e3 | webp | 14/15 | 0.83x         | 0.48x       |
| AVIF q50's DSSIM       | graphics | jxl-e3 | webp | 12/12 | 1.29x         | 0.63x       |
| AVIF q50's DSSIM       | photos   | jxl-e7 | webp | 14/15 | 0.77x         | 7.72x       |
| AVIF q50's DSSIM       | graphics | jxl-e7 | webp | 12/12 | 0.98x         | 10.25x      |
| SSIMULACRA2 70         | photos   | webp   | avif | 15/15 | 1.40x         | 0.27x       |
| SSIMULACRA2 70         | graphics | webp   | avif | 6/12  | 1.38x         | 0.20x       |
| SSIMULACRA2 70         | photos   | jxl-e3 | avif | 15/15 | 1.13x         | 0.14x       |
| SSIMULACRA2 70         | graphics | jxl-e3 | avif | 10/12 | 1.72x         | 0.14x       |
| SSIMULACRA2 70         | photos   | jxl-e5 | avif | 15/15 | 1.06x         | 1.02x       |
| SSIMULACRA2 70         | graphics | jxl-e5 | avif | 10/12 | 1.57x         | 1.21x       |
| SSIMULACRA2 70         | photos   | jxl-e7 | avif | 15/15 | 1.06x         | 1.94x       |
| SSIMULACRA2 70         | graphics | jxl-e7 | avif | 9/12  | 1.54x         | 2.49x       |
| SSIMULACRA2 70         | photos   | jxl-e3 | webp | 15/15 | 0.80x         | 0.45x       |
| SSIMULACRA2 70         | graphics | jxl-e3 | webp | 8/12  | 1.26x         | 0.67x       |
| SSIMULACRA2 70         | photos   | jxl-e7 | webp | 15/15 | 0.76x         | 7.36x       |
| SSIMULACRA2 70         | graphics | jxl-e7 | webp | 6/12  | 1.12x         | 10.89x      |
| SSIMULACRA2 85         | photos   | webp   | avif | 13/15 | 1.35x         | 0.26x       |
| SSIMULACRA2 85         | graphics | webp   | avif | 8/12  | 1.77x         | 0.28x       |
| SSIMULACRA2 85         | photos   | jxl-e3 | avif | 15/15 | 0.96x         | 0.11x       |
| SSIMULACRA2 85         | graphics | jxl-e3 | avif | 12/12 | 1.60x         | 0.16x       |
| SSIMULACRA2 85         | photos   | jxl-e5 | avif | 15/15 | 0.93x         | 0.76x       |
| SSIMULACRA2 85         | graphics | jxl-e5 | avif | 12/12 | 1.40x         | 1.30x       |
| SSIMULACRA2 85         | photos   | jxl-e7 | avif | 15/15 | 0.94x         | 1.40x       |
| SSIMULACRA2 85         | graphics | jxl-e7 | avif | 12/12 | 1.23x         | 2.35x       |
| SSIMULACRA2 85         | photos   | jxl-e3 | webp | 13/15 | 0.73x         | 0.42x       |
| SSIMULACRA2 85         | graphics | jxl-e3 | webp | 8/12  | 1.01x         | 0.58x       |
| SSIMULACRA2 85         | photos   | jxl-e7 | webp | 13/15 | 0.70x         | 5.42x       |
| SSIMULACRA2 85         | graphics | jxl-e7 | webp | 8/12  | 0.83x         | 7.83x       |

## Per image, at AVIF q50's SSIMULACRA2 (bytes / AVIF's; KB = 1,024 B)

| image                      | width | AVIF KB | AVIF CPU ms | WebP  | JXL e3 | JXL e5 | JXL e7 | JXL e3 CPU ms | JXL e7 CPU ms |
| -------------------------- | ----- | ------- | ----------- | ----- | ------ | ------ | ------ | ------------- | ------------- |
| dirt-texture-mtb           | 640   | 23.2    | 95          | 1.34x | 1.09x  | 1.08x  | 1.07x  | 10            | 130           |
| dirt-texture-mtb           | 1200  | 66.6    | 243         | 1.41x | 1.09x  | 1.03x  | 1.02x  | 30            | 457           |
| dirt-texture-mtb           | 1920  | 148.6   | 534         | 1.41x | 1.07x  | 0.97x  | 0.96x  | 80            | 1204          |
| flat-graphic-text          | 640   | 13.2    | 69          | 1.29x | 1.76x  | 1.26x  | 1.30x  | 10            | 123           |
| flat-graphic-text          | 1200  | 31.7    | 123         | 1.33x | 1.74x  | 1.41x  | 1.32x  | 20            | 421           |
| flat-graphic-text          | 1920  | 49.1    | 326         | 1.86x | 2.44x  | 1.88x  | 1.21x  | 52            | 1125          |
| foliage-mtb                | 640   | 34.5    | 140         | n/a   | 1.08x  | 1.05x  | 1.05x  | 10            | 141           |
| foliage-mtb                | 1200  | 92.9    | 410         | 1.34x | 1.10x  | 1.04x  | 1.02x  | 30            | 612           |
| foliage-mtb                | 1920  | 189.1   | 845         | 1.40x | 1.13x  | 1.03x  | 0.99x  | 80            | 1441          |
| ice-sky                    | 640   | 10.6    | 59          | 1.35x | 1.15x  | 1.08x  | 1.10x  | 10            | 127           |
| ice-sky                    | 1200  | 25.2    | 149         | 1.49x | 1.19x  | 1.06x  | 1.08x  | 20            | 463           |
| lowlight-render            | 640   | 8.4     | 41          | 1.20x | 0.88x  | 1.03x  | 1.06x  | 10            | 130           |
| neom-landscape             | 640   | 16.1    | 88          | 1.42x | 1.29x  | 1.16x  | 1.21x  | 10            | 154           |
| neom-landscape             | 1200  | 50.6    | 240         | 1.54x | 1.27x  | 1.18x  | 1.19x  | 30            | 533           |
| neom-landscape             | 1920  | 119.5   | 538         | 1.55x | 1.20x  | 1.13x  | 1.14x  | 90            | 1347          |
| saturated-gradient-graphic | 640   | 11.8    | 86          | 1.97x | 1.73x  | 1.30x  | 1.33x  | 10            | 190           |
| saturated-gradient-graphic | 1200  | 22.4    | 221         | 2.43x | 1.89x  | 1.31x  | 1.39x  | 48            | 729           |
| saturated-gradient-graphic | 1920  | 38.3    | 385         | 2.88x | 1.91x  | 1.29x  | 1.39x  | 110           | 1887          |
| skin-portrait              | 640   | 13.4    | 126         | 1.32x | 1.18x  | 1.11x  | 1.12x  | 10            | 150           |
| skin-portrait              | 1200  | 37.9    | 195         | 1.46x | 1.18x  | 1.06x  | 1.06x  | 30            | 539           |
| skin-portrait              | 1920  | 80.3    | 389         | 1.56x | 1.20x  | 1.01x  | 1.02x  | 90            | 1459          |
| ui-dark                    | 640   | 9.0     | 72          | 1.32x | 1.78x  | 1.65x  | 1.66x  | 10            | 160           |
| ui-dark                    | 1200  | 20.9    | 193         | 1.49x | 1.85x  | 1.60x  | 1.63x  | 30            | 521           |
| ui-dark                    | 1920  | 37.2    | 358         | 1.73x | 1.75x  | 1.52x  | 1.51x  | 70            | 1311          |
| ui-text-light              | 640   | 15.8    | 127         | 1.22x | 1.66x  | 1.44x  | 1.50x  | 10            | 133           |
| ui-text-light              | 1200  | 40.3    | 342         | 1.42x | 1.90x  | 1.61x  | 1.55x  | 27            | 460           |
| ui-text-light              | 1920  | 71.0    | 588         | 1.35x | 2.05x  | 1.93x  | 1.65x  | 68            | 1116          |

## Per image, at SSIMULACRA2 85 (bytes / AVIF's; KB = 1,024 B)

| image                      | width | AVIF KB | AVIF CPU ms | WebP  | JXL e3 | JXL e5 | JXL e7 | JXL e3 CPU ms | JXL e7 CPU ms |
| -------------------------- | ----- | ------- | ----------- | ----- | ------ | ------ | ------ | ------------- | ------------- |
| dirt-texture-mtb           | 640   | 63.7    | 133         | 1.29x | 0.96x  | 1.01x  | 1.01x  | 10            | 140           |
| dirt-texture-mtb           | 1200  | 199.2   | 361         | 1.27x | 0.95x  | 0.97x  | 0.98x  | 40            | 504           |
| dirt-texture-mtb           | 1920  | 393.1   | 711         | 1.35x | 0.99x  | 0.96x  | 0.96x  | 90            | 1180          |
| flat-graphic-text          | 640   | 23.7    | 88          | n/a   | 1.27x  | 1.07x  | 1.05x  | 10            | 110           |
| flat-graphic-text          | 1200  | 50.5    | 113         | n/a   | 1.40x  | 1.23x  | 1.16x  | 20            | 330           |
| flat-graphic-text          | 1920  | 60.0    | 355         | n/a   | 2.27x  | 1.88x  | 1.80x  | 60            | 847           |
| foliage-mtb                | 640   | 86.4    | 170         | 1.27x | 1.00x  | 1.03x  | 1.04x  | 10            | 160           |
| foliage-mtb                | 1200  | 224.1   | 497         | 1.24x | 1.00x  | 1.03x  | 1.02x  | 40            | 511           |
| foliage-mtb                | 1920  | 414.3   | 929         | 1.27x | 1.02x  | 0.99x  | 0.99x  | 90            | 1204          |
| ice-sky                    | 640   | 23.6    | 70          | 1.40x | 1.05x  | 0.92x  | 0.94x  | 10            | 100           |
| ice-sky                    | 1200  | 57.4    | 169         | 1.63x | 1.03x  | 0.91x  | 0.93x  | 30            | 347           |
| lowlight-render            | 640   | 34.2    | 62          | 1.28x | 0.67x  | 0.72x  | 0.73x  | 10            | 130           |
| neom-landscape             | 640   | 52.1    | 115         | 1.54x | 1.04x  | 0.93x  | 0.94x  | 10            | 154           |
| neom-landscape             | 1200  | 193.2   | 372         | n/a   | 0.92x  | 0.86x  | 0.87x  | 40            | 519           |
| neom-landscape             | 1920  | 532.4   | 861         | n/a   | 0.90x  | 0.85x  | 0.86x  | 110           | 1326          |
| saturated-gradient-graphic | 640   | 16.5    | 69          | 1.92x | 1.50x  | 1.12x  | 1.15x  | 20            | 180           |
| saturated-gradient-graphic | 1200  | 31.4    | 170         | 2.69x | 1.61x  | 1.10x  | 1.16x  | 45            | 619           |
| saturated-gradient-graphic | 1920  | 65.1    | 391         | 3.82x | 1.39x  | 0.91x  | 0.97x  | 110           | 1577          |
| skin-portrait              | 640   | 34.8    | 187         | 1.35x | 0.95x  | 0.93x  | 0.94x  | 19            | 166           |
| skin-portrait              | 1200  | 121.9   | 285         | 1.51x | 0.86x  | 0.83x  | 0.84x  | 45            | 530           |
| skin-portrait              | 1920  | 337.3   | 662         | 1.51x | 0.81x  | 0.78x  | 0.80x  | 100           | 1348          |
| ui-dark                    | 640   | 12.1    | 76          | 1.45x | 1.82x  | 1.63x  | 1.62x  | 10            | 140           |
| ui-dark                    | 1200  | 26.6    | 208         | 1.63x | 1.96x  | 1.74x  | 1.70x  | 30            | 480           |
| ui-dark                    | 1920  | 45.3    | 386         | 1.94x | 1.75x  | 1.64x  | 1.56x  | 70            | 1214          |
| ui-text-light              | 640   | 23.0    | 145         | 1.39x | 1.82x  | 1.46x  | 1.50x  | 10            | 130           |
| ui-text-light              | 1200  | 68.1    | 434         | 1.42x | 1.58x  | 1.33x  | 1.23x  | 41            | 410           |
| ui-text-light              | 1920  | 125.0   | 825         | n/a   | 1.59x  | 1.46x  | 1.24x  | 70            | 1000          |

## cjxl peak RSS (MB), median / max across every encode

| width | e3        | e5        | e7        |
| ----- | --------- | --------- | --------- |
| 640   | 25 / 33   | 28 / 36   | 43 / 82   |
| 1200  | 57 / 77   | 64 / 88   | 100 / 165 |
| 1920  | 136 / 186 | 158 / 218 | 232 / 453 |
