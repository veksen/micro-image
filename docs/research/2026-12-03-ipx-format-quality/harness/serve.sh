#!/bin/sh
# Installs four ipx majors into scratch/ and serves scratch/img on 127.0.0.1:
# 4.1.0 on 3401, 3.1.3 on 3402, 2.1.2 on 3403, 1.3.2 on 3404.
set -e
cd "$(dirname "$0")/../scratch"
for v in 4.1.0 3.1.3 2.1.2 1.3.2; do
  mkdir -p "ipx-$v"
  (cd "ipx-$v" && [ -d node_modules/ipx ] || (npm init -y >/dev/null && npm i -s "ipx@$v"))
done
./ipx-4.1.0/node_modules/.bin/ipx serve --dir ./img --port 3401 --host 127.0.0.1 > ipx4.log 2>&1 &
(cd ipx-3.1.3 && HOST=127.0.0.1 ./node_modules/.bin/ipx serve --dir ../img --port 3402 > ../ipx3.log 2>&1 &)
(cd ipx-2.1.2 && HOST=127.0.0.1 ./node_modules/.bin/ipx serve --dir ../img --port 3403 > ../ipx2.log 2>&1 &)
(cd ipx-1.3.2 && IPX_DIR=../img HOST=127.0.0.1 PORT=3404 ./node_modules/.bin/ipx > ../ipx1.log 2>&1 &)
sleep 4 && echo "ipx 4.1.0 :3401, 3.1.3 :3402, 2.1.2 :3403, 1.3.2 :3404"
