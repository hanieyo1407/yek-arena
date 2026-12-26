#!/bin/sh
# Compiles the Android relay for a desktop JVM so the LAN tests can use it. Usage: build.sh <output folder>
# Prints the class path. Needs a JDK 17 or newer and, the first time, internet access for five small libraries.
set -e
here=$(cd "$(dirname "$0")" && pwd); out=${1:?output folder}; mkdir -p "$out/jars" "$out/classes"
for u in org/java-websocket/Java-WebSocket/1.6.0/Java-WebSocket-1.6.0 org/jmdns/jmdns/3.6.1/jmdns-3.6.1 org/slf4j/slf4j-api/2.0.17/slf4j-api-2.0.17 org/slf4j/slf4j-nop/2.0.17/slf4j-nop-2.0.17 org/json/json/20250517/json-20250517; do
  f="$out/jars/$(basename "$u").jar"; [ -s "$f" ] || curl -fsSL -o "$f" "https://repo1.maven.org/maven2/$u.jar"
done
javac -Xlint:all,-options --release 11 -cp "$out/jars/*" -d "$out/classes" "$here/../android/app/src/main/java/com/yekarena/app/Relay.java" "$here/RelayMain.java" 1>&2
echo "$out/classes:$out/jars/*"
