import com.android.apksig.ApkVerifier;
import com.android.apksig.util.DataSources;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.zip.ZipFile;

/** Verifies each APK member against the independently known distribution certificate. */
class VerifyAndroidApkSet {
    public static void main(String[] args) {
        if (args.length != 2 || !args[1].replace(":", "").matches("[0-9a-fA-F]{64}")) {
            System.err.println("Usage: java --class-path apksigner.jar VerifyAndroidApkSet.java RELEASE.apks APP_SIGNING_CERT_SHA256");
            System.exit(2);
        }
        try {
            Path file = Path.of(args[0]);
            byte[] expected = HexFormat.of().parseHex(args[1].replace(":", ""));
            String before = hashFile(file);
            List<String> entries = verify(file, expected);
            if (!hashFile(file).equals(before)) {
                throw new SecurityException("The APK set changed during verification.");
            }
            System.out.printf("Verified %d APK members%nAPK set SHA-256: %s%nApp-signing certificate SHA-256: %s%n",
                    entries.size(), before, HexFormat.of().formatHex(expected));
            entries.forEach(System.out::println);
        } catch (Exception error) {
            System.err.println(error.getMessage());
            System.exit(1);
        }
    }

    private static List<String> verify(Path file, byte[] expected) throws Exception {
        var records = new ArrayList<String>();
        try (ZipFile archive = new ZipFile(file.toFile())) {
            var names = new HashSet<String>();
            var files = archive.stream().filter(entry -> !entry.isDirectory()).toList();
            for (var entry : files) {
                if (!names.add(entry.getName())) {
                    throw new SecurityException("Duplicate archive entry: " + entry.getName());
                }
            }
            if (!names.contains("toc.pb")) {
                throw new SecurityException("Missing APK set table of contents.");
            }
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            for (var entry : files) {
                if (!entry.getName().endsWith(".apk")) {
                    continue;
                }
                try (var stream = archive.getInputStream(entry)) {
                    byte[] apk = stream.readAllBytes();
                    verifyApk(apk, expected, hash);
                    records.add(HexFormat.of().formatHex(hash.digest(apk)) + "  " + entry.getName());
                } catch (Exception error) {
                    throw new SecurityException(entry.getName() + ": " + error.getMessage(), error);
                }
            }
        }
        if (records.isEmpty()) {
            throw new SecurityException("The APK set contains no APK members.");
        }
        return records;
    }

    private static void verifyApk(byte[] apk, byte[] expected, MessageDigest hash) throws Exception {
        var result = new ApkVerifier.Builder(DataSources.asDataSource(ByteBuffer.wrap(apk))).build().verify();
        if (!result.isVerified()) {
            throw new SecurityException("APK signature verification failed: " + result.getErrors());
        }
        if (!(result.isVerifiedUsingV2Scheme() || result.isVerifiedUsingV3Scheme() || result.isVerifiedUsingV31Scheme())) {
            throw new SecurityException("No verified APK signature scheme v2 or newer.");
        }
        var signers = result.getSignerCertificates();
        if (signers.size() != 1 || !MessageDigest.isEqual(expected, hash.digest(signers.get(0).getEncoded()))) {
            throw new SecurityException("App-signing certificate does not match.");
        }
    }

    private static String hashFile(Path file) throws Exception {
        var digest = MessageDigest.getInstance("SHA-256");
        try (var stream = new DigestInputStream(Files.newInputStream(file), digest)) {
            stream.transferTo(OutputStream.nullOutputStream());
        }
        return HexFormat.of().formatHex(digest.digest());
    }
}
