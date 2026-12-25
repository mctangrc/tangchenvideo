#!/usr/bin/env bash
set -e
PROJ="$(cd "$(dirname "$0")" && pwd)"
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-arm64
export PATH="$JAVA_HOME/bin:$PATH"
SDK=/opt/android-sdk
AJ=$SDK/platforms/android-34/android.jar
BT=$SDK/build-tools/34.0.0
KOTLIN=/opt/kotlin
BUILD=$PROJ/build
OUT="$PROJ/../视频聚合下载器-Android-核心版-1.15.0.apk"

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes"

aapt2 compile --dir "$PROJ/app/src/main/res" -o "$BUILD/res.zip"
aapt2 link -o "$BUILD/base.apk" \
    -I "$AJ" \
    --manifest "$PROJ/app/src/main/AndroidManifest.xml" \
    -R "$BUILD/res.zip" \
    -A "$PROJ/app/src/main/assets" \
    --java "$BUILD/gen" \
    --auto-add-overlay

find "$BUILD/gen" -name '*.java' > "$BUILD/r_sources.txt"
javac --release 17 -encoding UTF-8 -classpath "$AJ" -d "$BUILD/classes" @"$BUILD/r_sources.txt"

COMPILER_CP="$KOTLIN/kotlin-compiler.jar:$(ls $KOTLIN/deps/*.jar | tr '\n' ':')"
java -cp "$COMPILER_CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
    -no-stdlib -kotlin-home "$KOTLIN" -jvm-target 17 \
    -classpath "$AJ:$BUILD/classes:$KOTLIN/kotlin-stdlib.jar" \
    -d "$BUILD/classes" \
    $(find "$PROJ/app/src/main/java" -name '*.kt')

(cd "$BUILD/classes" && zip -qr "$BUILD/classes.jar" .)
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 \
    --release --lib "$AJ" --min-api 24 \
    --output "$BUILD" "$BUILD/classes.jar" "$KOTLIN/kotlin-stdlib.jar"

cp "$BUILD/base.apk" "$BUILD/unaligned.apk"
(cd "$BUILD" && zip -q -j unaligned.apk classes.dex)

zipalign -f -p 4 "$BUILD/unaligned.apk" "$BUILD/aligned.apk"
KS="$PROJ/debug.keystore"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass android -alias androiddebugkey \
    -keypass android -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=VideoHub Android, OU=Dev, O=VideoHub, L=, ST=, C=CN" >/dev/null 2>&1
fi
apksigner sign --ks "$KS" --ks-key-alias androiddebugkey \
    --ks-pass pass:android --key-pass pass:android \
    --v1-signing-enabled true --v2-signing-enabled true \
    --out "$OUT" "$BUILD/aligned.apk"
echo "== built =="
ls -lh "$OUT"
