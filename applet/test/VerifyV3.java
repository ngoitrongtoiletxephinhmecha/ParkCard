import com.licel.jcardsim.base.Simulator;
import com.licel.jcardsim.base.SimulatorSystem;
import java.nio.file.*;
import java.math.BigInteger;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import javax.crypto.Cipher;
import javax.crypto.spec.SecretKeySpec;
import javax.crypto.spec.IvParameterSpec;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.*;
import javacard.framework.AID;
import parkcard.ParkCardApplet;

// Desktop-only Java 17 test harness. No diagnostic INS or key export on the applet.
public class VerifyV3 {
    static final HexFormat hex = HexFormat.of().withUpperCase();
    static Object field(Object target, String name) throws Exception {
        Field f = target.getClass().getDeclaredField(name);
        f.setAccessible(true);
        return f.get(target);
    }
    public static void main(String[] args) throws Exception {
        Simulator sim = new Simulator();
        AID aid = new AID(hex.parseHex("112233445501"),(short)0,(byte)6);
        sim.installApplet(aid,ParkCardApplet.class);
        if (!sim.selectApplet(aid)) throw new AssertionError("select");
        Method getRuntime = SimulatorSystem.class.getDeclaredMethod("getRuntime");
        getRuntime.setAccessible(true);
        Object runtime = getRuntime.invoke(null);
        Method getApplet = runtime.getClass().getDeclaredMethod("getApplet",AID.class);
        getApplet.setAccessible(true);
        Object applet = getApplet.invoke(runtime,aid);
        String sw = "9000";
        int n = 0;
        byte[] image = null, record = null, expectedRecord = null, challenge = null;
        byte[] expectedImage = new byte[6144];
        int imageEnd = 0;
        BigInteger modulus = null, exponent = null;
        for (String line : Files.readAllLines(Path.of(args[0]))) {
            if (line.startsWith("# SW ")) sw = line.substring(5,9);
            if (!line.startsWith("/send ")) continue;
            byte[] cmd = hex.parseHex(line.substring(6).trim());
            byte[] reply = sim.transmitCommand(cmd);
            n++;
            if (!hex.formatHex(reply).endsWith(sw)) throw new AssertionError(
                "APDU " + n + " " + line.substring(0,16) + " expected " + sw + " got " + hex.formatHex(reply));
            if (cmd[1] == 0x20 && sw.equals("9000")) {
                System.out.println("KDF " + hex.formatHex((byte[])field(applet,"cardSalt")) + " " +
                    hex.formatHex((byte[])field(applet,"sessionDek")) + " " +
                    hex.formatHex((byte[])field(applet,"wrappedDekByPin")));
            }
            if (cmd[1] == 0x38 && cmd[2] == 1 && sw.equals("9000")) {
                int count = cmd[4] & 255;
                System.arraycopy(cmd,5,expectedImage,192*cmd[3],count);
                imageEnd = 192*cmd[3]+count;
            }
            if (cmd[1] == 0x38 && cmd[2] == 2 && sw.equals("9000")) {
                image = ((byte[])field(applet,"encryptedAvatarData")).clone();
                record = ((byte[])field(applet,"encryptedCustomerData")).clone();
                Cipher aes = Cipher.getInstance("AES/CBC/NoPadding");
                aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec((byte[])field(applet,"sessionDek"),"AES"),
                    new IvParameterSpec((byte[])field(applet,"avatarIv")));
                if (!Arrays.equals(aes.doFinal(expectedImage,0,imageEnd), Arrays.copyOf(image,imageEnd)))
                    throw new AssertionError("AES-CBC chain");

            }
            if ((cmd[1] == 0x24 || cmd[1] == 0x26) && sw.equals("9000") && image != null) {
                if (!Arrays.equals(image, (byte[])field(applet,"encryptedAvatarData")) ||
                    !Arrays.equals(record, (byte[])field(applet,"encryptedCustomerData"))) throw new AssertionError("ciphertext");
            }
            if (sw.equals("9000")) {
                byte[] bytes = Arrays.copyOf(reply,reply.length-2);
                if (cmd[1] == 0x30) {
                    expectedRecord = Arrays.copyOfRange(cmd,5,133);
                    record = ((byte[])field(applet,"encryptedCustomerData")).clone();
                }
                if (cmd[1] == 0x32 && cmd[2] == 0 && !Arrays.equals(bytes,expectedRecord))
                    throw new AssertionError("profile");
                if (cmd[1] == 0x3A && cmd[2] == 1) {
                    int off = cmd[3]*192;
                    if (!Arrays.equals(bytes,Arrays.copyOfRange(expectedImage,off,Math.min(off+192,imageEnd))))
                        throw new AssertionError("photo chunk " + cmd[3]);
                }
                if (cmd[1] == 0x40) modulus = new BigInteger(1,bytes);
                if (cmd[1] == 0x42) exponent = new BigInteger(1,bytes);
                if (cmd[1] == 0x44 && cmd[2] == 1) challenge = Arrays.copyOfRange(cmd,5,cmd.length);
                if (cmd[1] == 0x44 && cmd[2] == 2) {
                    Signature verifier = Signature.getInstance("SHA1withRSA");
                    verifier.initVerify(KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(modulus,exponent)));
                    verifier.update(challenge);
                    if (!verifier.verify(bytes)) throw new AssertionError("RSA signature");
                }
            }
            sw = "9000";
        }
        System.out.println("Java Card APDUs passed: " + n);
    }
}
