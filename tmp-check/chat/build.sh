set -e; cd "$(dirname "$0")"; B=$(ls -d $ANDROID_HOME/build-tools/3[45]* | tail -1); J=$ANDROID_HOME/platforms/android-34/android.jar; [ -f $J ] || J=$(ls $ANDROID_HOME/platforms/*/android.jar | tail -1)
mkdir -p o; $B/aapt2 link -o o/u.apk --manifest AndroidManifest.xml -I $J
javac -source 8 -target 8 -cp $J -d o src/com/example/chat/*.java; $B/d8 --lib $J --min-api 26 --output o o/com/example/chat/*.class; (cd o && zip -qj u.apk classes.dex)
$B/zipalign -f 4 o/u.apk o/a.apk; keytool -genkeypair -keystore o/k -storepass android -alias a -keyalg RSA -dname CN=t -validity 99 2>/dev/null
$B/apksigner sign --ks o/k --ks-pass pass:android --out o/chat.apk o/a.apk
