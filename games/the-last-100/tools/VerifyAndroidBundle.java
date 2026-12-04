import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Set;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;

/** Checks a signed AAB against a separately known upload certificate fingerprint. */
class VerifyAndroidBundle {
    public static void main(String[] args) {
        if (args.length != 2 || !args[1].replace(":", "").matches("[0-9a-fA-F]{64}")) {
            System.err.println("Usage: java VerifyAndroidBundle.java RELEASE.aab UPLOAD_CERT_SHA256");
            System.exit(2);
        }
        try {
            Path bundle = Path.of(args[0]);
            byte[] expected = HexFormat.of().parseHex(args[1].replace(":", ""));
            String before = hashFile(bundle);
            int verified = verify(bundle, expected);
            if (!hashFile(bundle).equals(before)) {
                throw new SecurityException("The bundle changed during verification.");
            }
            System.out.printf("Verified %d signed AAB entries%nBundle SHA-256: %s%nUpload certificate SHA-256: %s%n",
                    verified, before, HexFormat.of().formatHex(expected));
        } catch (Exception error) {
            System.err.println(error.getMessage());
            System.exit(1);
        }
    }

    private static int verify(Path bundle, byte[] expected) throws Exception {
        try (JarFile jar = new JarFile(bundle.toFile(), true)) {
            var entries = jar.stream().filter(entry -> !entry.isDirectory()).toList();
            var names = new HashSet<String>();
            for (JarEntry entry : entries) {
                if (!names.add(entry.getName())) {
                    throw new SecurityException("Duplicate archive entry: " + entry.getName());
                }
            }
            if (!names.containsAll(Set.of("BundleConfig.pb", "base/manifest/AndroidManifest.xml"))) {
                throw new SecurityException("The AAB bundle config or base manifest is missing.");
            }
            Set<String> metadata = signatureMetadata(names);
            MessageDigest fingerprint = MessageDigest.getInstance("SHA-256");
            int verified = 0;
            for (JarEntry entry : entries) {
                if (metadata.contains(entry.getName())) {
                    continue;
                }
                try (var stream = jar.getInputStream(entry)) {
                    stream.transferTo(OutputStream.nullOutputStream());
                }
                var signers = entry.getCodeSigners();
                if (signers == null) {
                    throw new SecurityException("Unsigned entry: " + entry.getName());
                }
                if (signers.length != 1) {
                    throw new SecurityException("Expected a single signer for " + entry.getName());
                }
                var certificates = signers[0].getSignerCertPath().getCertificates();
                if (certificates.isEmpty() || !(certificates.get(0) instanceof X509Certificate certificate)
                        || !MessageDigest.isEqual(expected, fingerprint.digest(certificate.getEncoded()))) {
                    throw new SecurityException("Upload certificate does not match for " + entry.getName());
                }
                certificate.checkValidity();
                verified++;
            }
            return verified;
        }
    }

    private static Set<String> signatureMetadata(Set<String> names) {
        String manifest = "META-INF/MANIFEST.MF";
        var descriptors = names.stream().filter(name -> name.matches("META-INF/[A-Z0-9_-]+\\.SF")).toList();
        if (!names.contains(manifest) || descriptors.size() != 1) {
            throw new SecurityException("Expected one standard JAR signature and a signed manifest.");
        }
        String descriptor = descriptors.get(0);
        String prefix = descriptor.substring(0, descriptor.length() - 3);
        var blocks = Set.of(prefix + ".RSA", prefix + ".DSA", prefix + ".EC").stream().filter(names::contains).toList();
        if (blocks.size() != 1) {
            throw new SecurityException("Expected one signature block matching " + descriptor);
        }
        return Set.of(manifest, descriptor, blocks.get(0));
    }

    private static String hashFile(Path file) throws Exception {
        var hash = MessageDigest.getInstance("SHA-256");
        try (var stream = new DigestInputStream(Files.newInputStream(file), hash)) {
            stream.transferTo(OutputStream.nullOutputStream());
        }
        return HexFormat.of().formatHex(hash.digest());
    }
}
