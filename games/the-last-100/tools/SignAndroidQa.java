import com.android.apksig.ApkSigner;
import com.android.apksig.util.DataSources;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.List;

/** Bridges stdin to Android SDK apksig using the conventional local debug key. */
class SignAndroidQa {
    public static void main(String[] args) throws Exception {
        if (args.length != 2 || Files.exists(Path.of(args[1]))) {
            throw new IllegalArgumentException("Expected a debug keystore and a new output path.");
        }
        String alias = "androiddebugkey";
        char[] debugPassword = "android".toCharArray();
        KeyStore store = KeyStore.getInstance(Path.of(args[0]).toFile(), debugPassword);
        var chain = store.getCertificateChain(alias);
        if (chain == null || !(store.getKey(alias, debugPassword) instanceof PrivateKey key)) {
            throw new IllegalArgumentException("The keystore has no standard Android debug key.");
        }
        List<X509Certificate> certificates = Arrays.stream(chain)
            .map(cert -> (X509Certificate) cert).toList();
        ApkSigner.SignerConfig signer = new ApkSigner.SignerConfig.Builder("ANDROIDD", key, certificates).build();
        new ApkSigner.Builder(List.of(signer))
            .setInputApk(DataSources.asDataSource(ByteBuffer.wrap(System.in.readAllBytes())))
            .setOutputApk(Path.of(args[1]).toFile())
            .setAlignmentPreserved(true)
            .setLibraryPageAlignmentBytes(16384)
            .setV1SigningEnabled(true)
            .setV2SigningEnabled(true)
            .setV3SigningEnabled(true)
            .build().sign();
    }
}
