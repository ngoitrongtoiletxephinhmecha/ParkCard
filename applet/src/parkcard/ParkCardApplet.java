package parkcard;

import javacard.framework.APDU;
import javacard.framework.Applet;
import javacard.framework.ISO7816;
import javacard.framework.ISOException;
import javacard.framework.JCSystem;
import javacard.framework.OwnerPIN;
import javacard.framework.Util;
import javacard.security.AESKey;
import javacard.security.CryptoException;
import javacard.security.KeyBuilder;
import javacard.security.KeyPair;
import javacard.security.MessageDigest;
import javacard.security.PrivateKey;
import javacard.security.RSAPublicKey;
import javacard.security.RandomData;
import javacard.security.Signature;
import javacardx.crypto.Cipher;

/**
 * ParkCardApplet - He thong Quan ly The thong minh Khu vui choi & Giai tri (ParkSmart)
 * Chuan: Java Card 2.2.2 (tuong thich 100% JCIDE Simulator:Default & JAVACOS Virtual Contact Reader 0)
 *
 * Package AID : 0x11, 0x22, 0x33, 0x44, 0x55       (1122334455)
 * Applet AID  : 0x11, 0x22, 0x33, 0x44, 0x55, 0x01 (112233445501)
 *
 * GIAI DOAN 2 (MOC 2 - BAO MAT MAT MA HOC AES-128 & RSA-1024):
 * 1. Ma hoa toan bo khoi du lieu khach hang 128-byte trong EEPROM bang AES-128-CBC (Data Encryption Key - DEK).
 * 2. Co che Boc Khoa Kep (Dual Key-Wrapping):
 *    - DEK ngau nhien 128-bit KHONG BAO GIO luu ban ro tren EEPROM, chi giai boc ra RAM tam thoi (CLEAR_ON_DESELECT) khi xac thuc PIN.
 *    - wrappedDekByPin   = AES_ECB(KEK_PIN, DEK)   voi KEK_PIN   = SHA1(cardSalt || PIN)[0..15]
 *    - wrappedDekByAdmin = AES_ECB(KEK_ADMIN, DEK) voi KEK_ADMIN = SHA1(cardSalt || AdminKey)[0..15]
 *    -> Khi Doi PIN (INS 0x24) hoac Admin Mo khoa PUK (INS 0x26): Chi giai boc va boc lai khoa DEK 16-byte,
 *       KHONG lam mat du lieu va khong can giai ma/ma hoa lai 128-byte EEPROM!
 * 3. Xac thuc the that chong lam gia bang RSA-1024 Challenge-Response (ALG_RSA_SHA_PKCS1).
 */
public class ParkCardApplet extends Applet {

    // ======================== HANG SO GIAO THUC APDU ========================
    public static final byte CLA_PARKCARD        = (byte) 0x80;

    // Nhom lenh Trang thai & Quan ly PIN
    public static final byte INS_GET_STATUS      = (byte) 0x10;
    public static final byte INS_SETUP_PIN       = (byte) 0x20;
    public static final byte INS_VERIFY_PIN      = (byte) 0x22;
    public static final byte INS_CHANGE_PIN      = (byte) 0x24;
    public static final byte INS_UNBLOCK_PIN     = (byte) 0x26;
    public static final byte INS_LOGOUT_PIN      = (byte) 0x28;

    // Nhom lenh Doc/Ghi khoi du lieu khach hang 128-byte (Ma hoa tu dong AES-128-CBC)
    public static final byte INS_WRITE_DATA      = (byte) 0x30;
    public static final byte INS_READ_DATA       = (byte) 0x32;
    public static final byte INS_CLEAR_CARD      = (byte) 0x34;
    public static final byte INS_READ_CIPHERTEXT = (byte) 0x36; // Doc ban ma EEPROM phuc vu Crypto Inspector

    // Nhom lenh Xac thuc The That RSA-1024 Challenge-Response
    public static final byte INS_GET_PUBKEY_MOD  = (byte) 0x40;
    public static final byte INS_GET_PUBKEY_EXP  = (byte) 0x42;
    public static final byte INS_SIGN_CHALLENGE  = (byte) 0x44;
    public static final byte INS_GEN_RSA_KEYPAIR = (byte) 0x46;

    // ======================== CAU HINH BAO MAT & BO NHO ========================
    private static final byte VERSION_MAJOR      = (byte) 0x02;
    private static final byte VERSION_MINOR      = (byte) 0x00;
    private static final byte SECURITY_STAGE     = (byte) 0x02; // 0x02 = Moc 2 (AES-128 + RSA-1024)

    private static final byte MAX_PIN_TRIES      = (byte) 0x03;
    private static final byte MIN_PIN_LENGTH     = (byte) 0x04;
    private static final byte MAX_PIN_LENGTH     = (byte) 0x08;
    private static final byte ADMIN_KEY_LENGTH   = (byte) 0x08;

    private static final short AES_BLOCK_LEN     = (short) 16;
    private static final short SALT_LEN          = (short) 8;
    private static final short PIN_HASH_LEN      = (short) 20;
    public static final short DATA_BLOCK_SIZE    = (short) 128;
    public static final short PUBLIC_PEEK_SIZE   = (short) 20;
    private static final short RSA_SIG_LEN       = (short) 128; // RSA-1024 = 128 bytes
    private static final short CIPHER_DUMP_LEN   = (short) 162; // [keyWrapVer 2B][IV 16B][WrappedDEK 16B][Cipher 128B]
    private static final short TEMP_BUFFER_SIZE  = (short) 160;

    private static final short SW_PIN_TRIES_MASK = (short) 0x63C0;
    private static final short SW_PIN_REUSED     = (short) 0x6A89;

    // ======================== LUU TRU BEN VUNG TREN EEPROM ========================
    private final OwnerPIN pin;
    private final byte[] adminMasterKey;

    // Du lieu khach hang luu duoi dang BAN MA AES-128-CBC (128 bytes) + Header nhan dien nhanh (20 bytes)
    private final byte[] encryptedCustomerData;
    private final byte[] publicHeaderPeek;

    // Vung luu tru Boc Khoa AES-128 (Key Wrapping Envelope)
    private final byte[] cardSalt;          // 8 bytes ngau nhien chong tan cong bang cau vong
    private final byte[] aesIv;             // 16 bytes Vector khoi tao cho AES-128-CBC
    private final byte[] wrappedDekByPin;   // 16 bytes Master Key DEK da boc bang KEK(PIN)
    private final byte[] wrappedDekByAdmin; // 16 bytes Master Key DEK da boc du phong bang KEK(Admin)
    private final byte[] prevPinHash1;      // 20 bytes SHA-1 bam cua ma PIN lien truoc (#1)
    private final byte[] prevPinHash2;      // 20 bytes SHA-1 bam cua ma PIN cach 2 lan (#2)
    private byte prevPinCount;
    private short keyWrapVersion;

    // Doi tuong Mat ma hoc khoi tao 1 lan duy nhat trong Constructor
    private final MessageDigest sha1;
    private final RandomData secureRandom;
    private final AESKey workingAesKey;
    private final Cipher aesEcbCipher;
    private final Cipher aesCbcCipher;
    private final KeyPair rsaKeyPair;
    private final Signature rsaSigner;

    // ======================== BO NHO RAM TAM THOI (CLEAR_ON_DESELECT) ========================
    private final byte[] tempBuffer;
    private final byte[] cryptoScratch; // 48 bytes RAM nhap dan xuat khoa SHA-1 & DEK tam
    private final byte[] sessionDek;    // 16 bytes DEK ban ro CHI nam tren RAM khi da mo khoa PIN!
    private final byte[] rsaSigCache;   // 128 bytes bo dem chu ky RSA tam thoi cho T=0 / T=1

    private byte pinInitialized;
    private byte dataInitialized;
    private byte rsaInitialized;
    private final boolean[] sessionDekLoaded; // Co RAM tu xoa khi rut the

    protected ParkCardApplet() {
        pin = new OwnerPIN(MAX_PIN_TRIES, MAX_PIN_LENGTH);

        adminMasterKey = new byte[ADMIN_KEY_LENGTH];
        Util.arrayFillNonAtomic(adminMasterKey, (short) 0, ADMIN_KEY_LENGTH, (byte) '9');

        encryptedCustomerData = new byte[DATA_BLOCK_SIZE];
        publicHeaderPeek = new byte[PUBLIC_PEEK_SIZE];
        cardSalt = new byte[SALT_LEN];
        aesIv = new byte[AES_BLOCK_LEN];
        wrappedDekByPin = new byte[AES_BLOCK_LEN];
        wrappedDekByAdmin = new byte[AES_BLOCK_LEN];
        prevPinHash1 = new byte[PIN_HASH_LEN];
        prevPinHash2 = new byte[PIN_HASH_LEN];

        // Cap phat cac bo dem RAM an toan (tu dong xoa sach ve 0 khi huy chon the / rut the)
        tempBuffer = JCSystem.makeTransientByteArray(TEMP_BUFFER_SIZE, JCSystem.CLEAR_ON_DESELECT);
        cryptoScratch = JCSystem.makeTransientByteArray((short) 48, JCSystem.CLEAR_ON_DESELECT);
        sessionDek = JCSystem.makeTransientByteArray(AES_BLOCK_LEN, JCSystem.CLEAR_ON_DESELECT);
        rsaSigCache = JCSystem.makeTransientByteArray(RSA_SIG_LEN, JCSystem.CLEAR_ON_DESELECT);
        sessionDekLoaded = JCSystem.makeTransientBooleanArray((short) 1, JCSystem.CLEAR_ON_DESELECT);

        // Khoi tao cac Engine mat ma phan cung Java Card 2.2.2
        sha1 = MessageDigest.getInstance(MessageDigest.ALG_SHA, false);
        secureRandom = RandomData.getInstance(RandomData.ALG_SECURE_RANDOM);
        workingAesKey = (AESKey) KeyBuilder.buildKey(KeyBuilder.TYPE_AES, KeyBuilder.LENGTH_AES_128, false);
        aesEcbCipher = Cipher.getInstance(Cipher.ALG_AES_BLOCK_128_ECB_NOPAD, false);
        aesCbcCipher = Cipher.getInstance(Cipher.ALG_AES_BLOCK_128_CBC_NOPAD, false);

        KeyPair kp;
        try {
            kp = new KeyPair(KeyPair.ALG_RSA, KeyBuilder.LENGTH_RSA_1024);
        } catch (CryptoException e) {
            kp = new KeyPair(KeyPair.ALG_RSA_CRT, KeyBuilder.LENGTH_RSA_1024);
        }
        rsaKeyPair = kp;
        rsaSigner = Signature.getInstance(Signature.ALG_RSA_SHA_PKCS1, false);

        pinInitialized = (byte) 0x00;
        dataInitialized = (byte) 0x00;
        rsaInitialized = (byte) 0x00;
        prevPinCount = (byte) 0x00;
        keyWrapVersion = (short) 0;

        register();
    }

    public static void install(byte[] bArray, short bOffset, byte bLength) {
        new ParkCardApplet();
    }

    public boolean select() {
        return true;
    }

    public void deselect() {
        clearSessionSecrets();
        pin.reset();
    }

    public void process(APDU apdu) {
        if (selectingApplet()) {
            return;
        }

        byte[] buf = apdu.getBuffer();
        if (buf[ISO7816.OFFSET_CLA] != CLA_PARKCARD) {
            ISOException.throwIt(ISO7816.SW_CLA_NOT_SUPPORTED);
        }

        byte ins = buf[ISO7816.OFFSET_INS];
        switch (ins) {
            case INS_GET_STATUS:
                handleGetStatus(apdu);
                break;
            case INS_SETUP_PIN:
                handleSetupPin(apdu);
                break;
            case INS_VERIFY_PIN:
                handleVerifyPin(apdu);
                break;
            case INS_CHANGE_PIN:
                handleChangePin(apdu);
                break;
            case INS_UNBLOCK_PIN:
                handleUnblockPin(apdu);
                break;
            case INS_LOGOUT_PIN:
                clearSessionSecrets();
                pin.reset();
                break;
            case INS_WRITE_DATA:
                handleWriteData(apdu);
                break;
            case INS_READ_DATA:
                handleReadData(apdu);
                break;
            case INS_CLEAR_CARD:
                handleClearCard(apdu);
                break;
            case INS_READ_CIPHERTEXT:
                handleReadCiphertext(apdu);
                break;
            case INS_GET_PUBKEY_MOD:
                handleGetPubKeyModulus(apdu);
                break;
            case INS_GET_PUBKEY_EXP:
                handleGetPubKeyExponent(apdu);
                break;
            case INS_SIGN_CHALLENGE:
                handleSignChallenge(apdu);
                break;
            case INS_GEN_RSA_KEYPAIR:
                handleGenRsaKeyPair(apdu);
                break;
            default:
                ISOException.throwIt(ISO7816.SW_INS_NOT_SUPPORTED);
                break;
        }
    }

    // ======================== NHOM LENH TRANG THAI & QUAN LY PIN / BOC KHOA ========================

    /**
     * INS 0x10 - Tra ve 10 byte trang thai the (Tuong thich nguoc hoan toan voi 8 byte dau cua Moc 1):
     * [0..1]: Version 2.0 | [2]: Stage=0x02 | [3]: pinInit | [4]: pinValid | [5]: tries
     * [6]: dataInit | [7]: pinLocked | [8]: aesKeyWrapped | [9]: rsaKeyReady
     */
    private void handleGetStatus(APDU apdu) {
        byte[] buf = apdu.getBuffer();
        byte tries = pin.getTriesRemaining();
        byte isLocked = (pinInitialized == (byte) 0x01 && tries == (byte) 0x00) ? (byte) 0x01 : (byte) 0x00;

        buf[0] = VERSION_MAJOR;
        buf[1] = VERSION_MINOR;
        buf[2] = SECURITY_STAGE;
        buf[3] = pinInitialized;
        buf[4] = (pin.isValidated() && sessionDekLoaded[0]) ? (byte) 0x01 : (byte) 0x00;
        buf[5] = tries;
        buf[6] = dataInitialized;
        buf[7] = isLocked;
        buf[8] = pinInitialized;
        buf[9] = rsaInitialized;

        apdu.setOutgoingAndSend((short) 0, (short) 10);
    }

    /**
     * INS 0x20 - Khoi tao ma PIN, sinh khoa ngau nhien AES-128 DEK (boc theo PIN & Admin)
     * dong thoi sinh cap khoa dinh danh RSA-1024 ngay tren chip the!
     */
    private void handleSetupPin(APDU apdu) {
        byte[] buf = apdu.getBuffer();
        byte p1 = buf[ISO7816.OFFSET_P1];
        short lc = receiveToTempBuffer(apdu);

        short pinOffset = (short) 0;
        short pinLen = lc;

        if (p1 == (byte) 0x00) {
            if (pinInitialized == (byte) 0x01) {
                ISOException.throwIt(ISO7816.SW_CONDITIONS_NOT_SATISFIED);
            }
        } else if (p1 == (byte) 0x01) {
            if (lc < (short) (ADMIN_KEY_LENGTH + MIN_PIN_LENGTH) ||
                lc > (short) (ADMIN_KEY_LENGTH + MAX_PIN_LENGTH)) {
                ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
            }
            verifyAdminKeyOrThrow(tempBuffer, (short) 0);
            pinOffset = (short) ADMIN_KEY_LENGTH;
            pinLen = (short) (lc - ADMIN_KEY_LENGTH);
        } else {
            ISOException.throwIt(ISO7816.SW_INCORRECT_P1P2);
        }

        validatePinFormatOrThrow(tempBuffer, pinOffset, pinLen);

        // 1. Sinh ngau nhien cardSalt (8B), aesIv (16B) va Master Key DEK (16B) tren RAM sessionDek
        secureRandom.generateData(cardSalt, (short) 0, SALT_LEN);
        secureRandom.generateData(aesIv, (short) 0, AES_BLOCK_LEN);
        secureRandom.generateData(sessionDek, (short) 0, AES_BLOCK_LEN);

        // 2. Boc DEK bang KEK dan xuat tu PIN nguoi dung -> luu vao wrappedDekByPin
        wrapDekWithSecret(tempBuffer, pinOffset, pinLen, sessionDek, wrappedDekByPin);

        // 3. Boc du phong DEK bang KEK dan xuat tu Admin Key -> luu vao wrappedDekByAdmin
        wrapDekWithSecret(adminMasterKey, (short) 0, (short) ADMIN_KEY_LENGTH, sessionDek, wrappedDekByAdmin);

        // 4. Sinh cap khoa RSA-1024 dinh danh duy nhat cho the (neu chua sinh)
        if (rsaInitialized == (byte) 0x00) {
            rsaKeyPair.genKeyPair();
            rsaInitialized = (byte) 0x01;
        }

        JCSystem.beginTransaction();
        Util.arrayFillNonAtomic(prevPinHash1, (short) 0, PIN_HASH_LEN, (byte) 0x00);
        Util.arrayFillNonAtomic(prevPinHash2, (short) 0, PIN_HASH_LEN, (byte) 0x00);
        prevPinCount = (byte) 0x00;
        pin.update(tempBuffer, pinOffset, (byte) pinLen);
        pinInitialized = (byte) 0x01;
        dataInitialized = (byte) 0x00;
        keyWrapVersion = (short) 1;
        JCSystem.commitTransaction();

        pin.check(tempBuffer, pinOffset, (byte) pinLen);
        sessionDekLoaded[0] = true;
    }

    /**
     * INS 0x22 - Kiem tra PIN & Giai boc khoa AES-128 Master Key (DEK) ra RAM phien lam viec
     */
    private void handleVerifyPin(APDU apdu) {
        if (pinInitialized == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_CONDITIONS_NOT_SATISFIED);
        }
        if (pin.getTriesRemaining() == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_FILE_INVALID); // 0x6983: The da bi khoa PIN
        }

        short lc = receiveToTempBuffer(apdu);
        if (lc < (short) MIN_PIN_LENGTH || lc > (short) MAX_PIN_LENGTH) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }

        if (!pin.check(tempBuffer, (short) 0, (byte) lc)) {
            clearSessionSecrets();
            short remaining = (short) (pin.getTriesRemaining() & 0x0F);
            ISOException.throwIt((short) (SW_PIN_TRIES_MASK | remaining));
        }

        // Giai boc wrappedDekByPin ra bo nho RAM tam thoi sessionDek
        unwrapDekWithSecret(tempBuffer, (short) 0, lc, wrappedDekByPin, sessionDek);
        sessionDekLoaded[0] = true;
    }

    /**
     * INS 0x24 - Doi ma PIN:
     * Giai boc DEK bang oldPin -> Boc lai chinh DEK do bang newPin!
     * Khoi du lieu 128-byte ma hoa AES-128 tren EEPROM giu nguyen 100%, khong mat du lieu!
     */
    private void handleChangePin(APDU apdu) {
        if (pinInitialized == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_CONDITIONS_NOT_SATISFIED);
        }
        if (pin.getTriesRemaining() == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_FILE_INVALID);
        }

        short lc = receiveToTempBuffer(apdu);
        if (lc < (short) (2 + MIN_PIN_LENGTH + MIN_PIN_LENGTH)) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }

        short oldLen = (short) (tempBuffer[0] & 0xFF);
        if (oldLen < (short) MIN_PIN_LENGTH || oldLen > (short) MAX_PIN_LENGTH) {
            ISOException.throwIt(ISO7816.SW_WRONG_DATA);
        }
        short newLenPos = (short) (1 + oldLen);
        if (newLenPos >= lc) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }

        short newLen = (short) (tempBuffer[newLenPos] & 0xFF);
        short newPinOffset = (short) (newLenPos + 1);
        if ((short) (newPinOffset + newLen) != lc) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }

        validatePinFormatOrThrow(tempBuffer, newPinOffset, newLen);

        if (!pin.check(tempBuffer, (short) 1, (byte) oldLen)) {
            clearSessionSecrets();
            short remaining = (short) (pin.getTriesRemaining() & 0x0F);
            ISOException.throwIt((short) (SW_PIN_TRIES_MASK | remaining));
        }

        // Kiem tra newPin khong duoc trung voi oldPin hien tai va 2 lan doi PIN truoc do
        if (newLen == oldLen &&
            Util.arrayCompare(tempBuffer, (short) 1, tempBuffer, newPinOffset, newLen) == (byte) 0) {
            ISOException.throwIt(SW_PIN_REUSED);
        }
        hashPinWithSalt(tempBuffer, newPinOffset, newLen, cryptoScratch, (short) 0);
        if (prevPinCount >= (byte) 1 &&
            Util.arrayCompare(cryptoScratch, (short) 0, prevPinHash1, (short) 0, PIN_HASH_LEN) == (byte) 0) {
            Util.arrayFillNonAtomic(cryptoScratch, (short) 0, PIN_HASH_LEN, (byte) 0x00);
            ISOException.throwIt(SW_PIN_REUSED);
        }
        if (prevPinCount >= (byte) 2 &&
            Util.arrayCompare(cryptoScratch, (short) 0, prevPinHash2, (short) 0, PIN_HASH_LEN) == (byte) 0) {
            Util.arrayFillNonAtomic(cryptoScratch, (short) 0, PIN_HASH_LEN, (byte) 0x00);
            ISOException.throwIt(SW_PIN_REUSED);
        }

        // 1. Giai boc DEK bang oldPin ra sessionDek
        unwrapDekWithSecret(tempBuffer, (short) 1, oldLen, wrappedDekByPin, sessionDek);
        // 2. Boc lai DEK bang newPin vao cryptoScratch[32..47] truoc khi ghi nguyen tu vao EEPROM
        wrapDekWithSecret(tempBuffer, newPinOffset, newLen, sessionDek, (short) 0, cryptoScratch, (short) 32);
        // 3. Bam oldPin de day vao lich su 2 ma PIN gan nhat
        hashPinWithSalt(tempBuffer, (short) 1, oldLen, cryptoScratch, (short) 0);

        JCSystem.beginTransaction();
        if (prevPinCount >= (byte) 1) {
            Util.arrayCopy(prevPinHash1, (short) 0, prevPinHash2, (short) 0, PIN_HASH_LEN);
            prevPinCount = (byte) 2;
        } else {
            prevPinCount = (byte) 1;
        }
        Util.arrayCopy(cryptoScratch, (short) 0, prevPinHash1, (short) 0, PIN_HASH_LEN);
        Util.arrayCopy(cryptoScratch, (short) 32, wrappedDekByPin, (short) 0, AES_BLOCK_LEN);
        pin.update(tempBuffer, newPinOffset, (byte) newLen);
        keyWrapVersion++;
        JCSystem.commitTransaction();

        Util.arrayFillNonAtomic(cryptoScratch, (short) 0, (short) 48, (byte) 0x00);
        pin.check(tempBuffer, newPinOffset, (byte) newLen);
        sessionDekLoaded[0] = true;
    }

    /**
     * INS 0x26 - Admin Mo khoa PUK:
     * Khoi phuc DEK tu ban boc du phong wrappedDekByAdmin roi boc lai sang PIN moi cho khach!
     */
    private void handleUnblockPin(APDU apdu) {
        if (pinInitialized == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_CONDITIONS_NOT_SATISFIED);
        }

        short lc = receiveToTempBuffer(apdu);
        if (lc != (short) ADMIN_KEY_LENGTH &&
            (lc < (short) (ADMIN_KEY_LENGTH + MIN_PIN_LENGTH) || lc > (short) (ADMIN_KEY_LENGTH + MAX_PIN_LENGTH))) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }

        verifyAdminKeyOrThrow(tempBuffer, (short) 0);
        clearSessionSecrets();

        if (lc == (short) ADMIN_KEY_LENGTH) {
            pin.resetAndUnblock();
        } else {
            short newPinLen = (short) (lc - ADMIN_KEY_LENGTH);
            validatePinFormatOrThrow(tempBuffer, (short) ADMIN_KEY_LENGTH, newPinLen);

            // Khoi phuc DEK tu wrappedDekByAdmin sang cryptoScratch[16..31], roi boc lai theo newPin!
            unwrapDekWithSecret(
                adminMasterKey,
                (short) 0,
                (short) ADMIN_KEY_LENGTH,
                wrappedDekByAdmin,
                cryptoScratch,
                (short) 16
            );
            wrapDekWithSecret(
                tempBuffer,
                (short) ADMIN_KEY_LENGTH,
                newPinLen,
                cryptoScratch,
                (short) 16,
                cryptoScratch,
                (short) 32
            );

            JCSystem.beginTransaction();
            Util.arrayCopy(cryptoScratch, (short) 32, wrappedDekByPin, (short) 0, AES_BLOCK_LEN);
            pin.update(tempBuffer, (short) ADMIN_KEY_LENGTH, (byte) newPinLen);
            pin.resetAndUnblock();
            keyWrapVersion++;
            JCSystem.commitTransaction();

            Util.arrayFillNonAtomic(cryptoScratch, (short) 0, (short) 48, (byte) 0x00);
        }
    }

    // ======================== NHOM LENH DOC/GHI MA HOA AES-128-CBC ========================

    /**
     * INS 0x30 - Nhan 128 byte Plaintext tu Backend, ma hoa AES-128-CBC bang sessionDek
     * va chi luu Ban Ma (Ciphertext) xuong EEPROM!
     */
    private void handleWriteData(APDU apdu) {
        requirePinAndDekUnlocked();

        short lc = receiveToTempBuffer(apdu);
        if (lc != DATA_BLOCK_SIZE) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }

        // Ma hoa 128-byte tu tempBuffer sang ban ma tam truoc khi commit
        workingAesKey.setKey(sessionDek, (short) 0);
        aesCbcCipher.init(workingAesKey, Cipher.MODE_ENCRYPT, aesIv, (short) 0, AES_BLOCK_LEN);

        JCSystem.beginTransaction();
        Util.arrayCopy(tempBuffer, (short) 0, publicHeaderPeek, (short) 0, PUBLIC_PEEK_SIZE);
        aesCbcCipher.doFinal(tempBuffer, (short) 0, DATA_BLOCK_SIZE, encryptedCustomerData, (short) 0);
        dataInitialized = (byte) 0x01;
        JCSystem.commitTransaction();

        workingAesKey.clearKey();
        Util.arrayFillNonAtomic(tempBuffer, (short) 0, DATA_BLOCK_SIZE, (byte) 0x00);
    }

    /**
     * INS 0x32 - Giai ma AES-128-CBC tu EEPROM ra RAM va tra ve 128 byte khi da mo khoa PIN
     */
    private void handleReadData(APDU apdu) {
        byte[] buf = apdu.getBuffer();
        byte p1 = buf[ISO7816.OFFSET_P1];

        if (p1 == (byte) 0x01) {
            apdu.setOutgoing();
            apdu.setOutgoingLength(PUBLIC_PEEK_SIZE);
            apdu.sendBytesLong(publicHeaderPeek, (short) 0, PUBLIC_PEEK_SIZE);
            return;
        }

        if (p1 != (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_INCORRECT_P1P2);
        }

        requirePinAndDekUnlocked();

        if (dataInitialized == (byte) 0x00) {
            Util.arrayFillNonAtomic(tempBuffer, (short) 0, DATA_BLOCK_SIZE, (byte) 0x00);
        } else {
            workingAesKey.setKey(sessionDek, (short) 0);
            aesCbcCipher.init(workingAesKey, Cipher.MODE_DECRYPT, aesIv, (short) 0, AES_BLOCK_LEN);
            aesCbcCipher.doFinal(encryptedCustomerData, (short) 0, DATA_BLOCK_SIZE, tempBuffer, (short) 0);
            workingAesKey.clearKey();
        }

        apdu.setOutgoing();
        apdu.setOutgoingLength(DATA_BLOCK_SIZE);
        apdu.sendBytesLong(tempBuffer, (short) 0, DATA_BLOCK_SIZE);
        Util.arrayFillNonAtomic(tempBuffer, (short) 0, DATA_BLOCK_SIZE, (byte) 0x00);
    }

    /**
     * INS 0x36 - Xuat truc tiep anh chup vung nho ma hoa tren EEPROM (162 bytes) phuc vu Crypto Inspector:
     * [0..1]: keyWrapVersion (2B) | [2..17]: aesIv (16B) | [18..33]: wrappedDekByPin (16B) | [34..161]: Ciphertext (128B)
     * Khong tiet lo bat ky khoa bi mat hay ban ro nao!
     */
    private void handleReadCiphertext(APDU apdu) {
        byte[] buf = apdu.getBuffer();
        Util.setShort(buf, (short) 0, keyWrapVersion);
        Util.arrayCopyNonAtomic(aesIv, (short) 0, buf, (short) 2, AES_BLOCK_LEN);
        Util.arrayCopyNonAtomic(wrappedDekByPin, (short) 0, buf, (short) 18, AES_BLOCK_LEN);

        apdu.setOutgoing();
        apdu.setOutgoingLength(CIPHER_DUMP_LEN);
        apdu.sendBytes((short) 0, (short) 34);
        apdu.sendBytesLong(encryptedCustomerData, (short) 0, DATA_BLOCK_SIZE);
    }

    /**
     * INS 0x34 - Xoa trang the ve trang thai xuat xuong (Yeu cau khoa Admin 8-byte)
     */
    private void handleClearCard(APDU apdu) {
        short lc = receiveToTempBuffer(apdu);
        if (lc != (short) ADMIN_KEY_LENGTH) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }
        verifyAdminKeyOrThrow(tempBuffer, (short) 0);

        clearSessionSecrets();

        JCSystem.beginTransaction();
        Util.arrayFillNonAtomic(encryptedCustomerData, (short) 0, DATA_BLOCK_SIZE, (byte) 0x00);
        Util.arrayFillNonAtomic(publicHeaderPeek, (short) 0, PUBLIC_PEEK_SIZE, (byte) 0x00);
        Util.arrayFillNonAtomic(aesIv, (short) 0, AES_BLOCK_LEN, (byte) 0x00);
        Util.arrayFillNonAtomic(wrappedDekByPin, (short) 0, AES_BLOCK_LEN, (byte) 0x00);
        Util.arrayFillNonAtomic(wrappedDekByAdmin, (short) 0, AES_BLOCK_LEN, (byte) 0x00);
        Util.arrayFillNonAtomic(prevPinHash1, (short) 0, PIN_HASH_LEN, (byte) 0x00);
        Util.arrayFillNonAtomic(prevPinHash2, (short) 0, PIN_HASH_LEN, (byte) 0x00);
        pinInitialized = (byte) 0x00;
        dataInitialized = (byte) 0x00;
        rsaInitialized = (byte) 0x00;
        prevPinCount = (byte) 0x00;
        keyWrapVersion = (short) 0;
        pin.resetAndUnblock();
        JCSystem.commitTransaction();
    }

    // ======================== NHOM LENH XAC THUC THE THAT RSA-1024 ========================

    /**
     * INS 0x40 - Xuat Modulus (128 bytes) cua RSA-1024 Public Key
     */
    private void handleGetPubKeyModulus(APDU apdu) {
        if (rsaInitialized == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_CONDITIONS_NOT_SATISFIED);
        }
        byte[] buf = apdu.getBuffer();
        RSAPublicKey pubKey = (RSAPublicKey) rsaKeyPair.getPublic();
        short len = pubKey.getModulus(buf, (short) 0);
        apdu.setOutgoingAndSend((short) 0, len);
    }

    /**
     * INS 0x42 - Xuat Public Exponent (thuong 3 bytes: 01 00 01) cua RSA-1024 Public Key
     */
    private void handleGetPubKeyExponent(APDU apdu) {
        if (rsaInitialized == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_CONDITIONS_NOT_SATISFIED);
        }
        byte[] buf = apdu.getBuffer();
        RSAPublicKey pubKey = (RSAPublicKey) rsaKeyPair.getPublic();
        short len = pubKey.getExponent(buf, (short) 0);
        apdu.setOutgoingAndSend((short) 0, len);
    }

    /**
     * INS 0x44 - Ky so Challenge bang RSA-1024 Private Key ben trong the (ALG_RSA_SHA_PKCS1):
     * - P1 = 0x00: Nhan Challenge va tra ve ngay 128-byte Signature (dung tien cho JCIDE Debug Shell).
     * - P1 = 0x01: Buoc 1 (Case 3 thuan) - Nhan Challenge & ky luu vao rsaSigCache -> 9000.
     * - P1 = 0x02: Buoc 2 (Case 2 thuan) - Doc 128-byte chu ky tu rsaSigCache -> 9000 (an toan tuyet doi tren ca T=0 & T=1).
     */
    private void handleSignChallenge(APDU apdu) {
        if (rsaInitialized == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_CONDITIONS_NOT_SATISFIED);
        }

        byte[] buf = apdu.getBuffer();
        byte p1 = buf[ISO7816.OFFSET_P1];

        if (p1 == (byte) 0x02) {
            apdu.setOutgoing();
            apdu.setOutgoingLength(RSA_SIG_LEN);
            apdu.sendBytesLong(rsaSigCache, (short) 0, RSA_SIG_LEN);
            return;
        }

        if (p1 != (byte) 0x00 && p1 != (byte) 0x01) {
            ISOException.throwIt(ISO7816.SW_INCORRECT_P1P2);
        }

        short lc = receiveToTempBuffer(apdu);
        if (lc < (short) 8 || lc > (short) 64) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }

        PrivateKey privKey = rsaKeyPair.getPrivate();
        rsaSigner.init(privKey, Signature.MODE_SIGN);
        short sigLen = rsaSigner.sign(tempBuffer, (short) 0, lc, rsaSigCache, (short) 0);

        if (p1 == (byte) 0x00) {
            apdu.setOutgoing();
            apdu.setOutgoingLength(sigLen);
            apdu.sendBytesLong(rsaSigCache, (short) 0, sigLen);
        }
    }

    /**
     * INS 0x46 - Sinh moi cap khoa RSA-1024 theo yeu cau Admin (Data = [AdminKey 8B])
     */
    private void handleGenRsaKeyPair(APDU apdu) {
        short lc = receiveToTempBuffer(apdu);
        if (lc != (short) ADMIN_KEY_LENGTH) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }
        verifyAdminKeyOrThrow(tempBuffer, (short) 0);

        rsaKeyPair.genKeyPair();
        rsaInitialized = (byte) 0x01;
    }

    // ======================== CAC HAM MAT MA & BAO VE NOI BO ========================

    /**
     * Dan xuat khoa boc 128-bit KEK = SHA1(cardSalt || secret)[0..15] dat tai cryptoScratch[0..15]
     */
    private void deriveKek(byte[] secretBuf, short secretOff, short secretLen) {
        sha1.reset();
        sha1.update(cardSalt, (short) 0, SALT_LEN);
        sha1.doFinal(secretBuf, secretOff, secretLen, cryptoScratch, (short) 0);
    }

    private void hashPinWithSalt(
        byte[] pinBuf,
        short pinOff,
        short pinLen,
        byte[] outBuf,
        short outOff
    ) {
        sha1.reset();
        sha1.update(cardSalt, (short) 0, SALT_LEN);
        sha1.doFinal(pinBuf, pinOff, pinLen, outBuf, outOff);
    }

    private void wrapDekWithSecret(
        byte[] secretBuf,
        short secretOff,
        short secretLen,
        byte[] plainDek,
        byte[] wrappedOut
    ) {
        wrapDekWithSecret(secretBuf, secretOff, secretLen, plainDek, (short) 0, wrappedOut, (short) 0);
    }

    private void wrapDekWithSecret(
        byte[] secretBuf,
        short secretOff,
        short secretLen,
        byte[] plainDek,
        short plainOff,
        byte[] wrappedOut,
        short wrappedOff
    ) {
        deriveKek(secretBuf, secretOff, secretLen);
        workingAesKey.setKey(cryptoScratch, (short) 0);
        aesEcbCipher.init(workingAesKey, Cipher.MODE_ENCRYPT);
        aesEcbCipher.doFinal(plainDek, plainOff, AES_BLOCK_LEN, wrappedOut, wrappedOff);
        workingAesKey.clearKey();
        Util.arrayFillNonAtomic(cryptoScratch, (short) 0, (short) 20, (byte) 0x00);
    }

    private void unwrapDekWithSecret(
        byte[] secretBuf,
        short secretOff,
        short secretLen,
        byte[] wrappedIn,
        byte[] plainDekOut
    ) {
        unwrapDekWithSecret(secretBuf, secretOff, secretLen, wrappedIn, plainDekOut, (short) 0);
    }

    private void unwrapDekWithSecret(
        byte[] secretBuf,
        short secretOff,
        short secretLen,
        byte[] wrappedIn,
        byte[] plainDekOut,
        short plainOutOff
    ) {
        deriveKek(secretBuf, secretOff, secretLen);
        workingAesKey.setKey(cryptoScratch, (short) 0);
        aesEcbCipher.init(workingAesKey, Cipher.MODE_DECRYPT);
        aesEcbCipher.doFinal(wrappedIn, (short) 0, AES_BLOCK_LEN, plainDekOut, plainOutOff);
        workingAesKey.clearKey();
        Util.arrayFillNonAtomic(cryptoScratch, (short) 0, (short) 20, (byte) 0x00);
    }

    private void clearSessionSecrets() {
        Util.arrayFillNonAtomic(sessionDek, (short) 0, AES_BLOCK_LEN, (byte) 0x00);
        sessionDekLoaded[0] = false;
    }

    private void requirePinAndDekUnlocked() {
        if (pinInitialized == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_CONDITIONS_NOT_SATISFIED);
        }
        if (pin.getTriesRemaining() == (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_FILE_INVALID);
        }
        if (!pin.isValidated() || !sessionDekLoaded[0]) {
            ISOException.throwIt(ISO7816.SW_SECURITY_STATUS_NOT_SATISFIED);
        }
    }

    private short receiveToTempBuffer(APDU apdu) {
        byte[] buf = apdu.getBuffer();
        short lc = (short) (buf[ISO7816.OFFSET_LC] & 0xFF);
        if (lc > TEMP_BUFFER_SIZE) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }

        short bytesRead = apdu.setIncomingAndReceive();
        short totalRead = (short) 0;
        while (bytesRead > (short) 0 && totalRead < lc) {
            short copyLen = bytesRead;
            if ((short) (totalRead + copyLen) > lc) {
                copyLen = (short) (lc - totalRead);
            }
            Util.arrayCopyNonAtomic(buf, ISO7816.OFFSET_CDATA, tempBuffer, totalRead, copyLen);
            totalRead += copyLen;
            if (totalRead < lc) {
                bytesRead = apdu.receiveBytes(ISO7816.OFFSET_CDATA);
            }
        }

        if (totalRead != lc) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }
        return totalRead;
    }

    private void validatePinFormatOrThrow(byte[] buffer, short offset, short length) {
        if (length < (short) MIN_PIN_LENGTH || length > (short) MAX_PIN_LENGTH) {
            ISOException.throwIt(ISO7816.SW_WRONG_LENGTH);
        }
        for (short i = 0; i < length; i++) {
            byte ch = buffer[(short) (offset + i)];
            if (ch < (byte) '0' || ch > (byte) '9') {
                ISOException.throwIt(ISO7816.SW_WRONG_DATA);
            }
        }
    }

    private void verifyAdminKeyOrThrow(byte[] buffer, short offset) {
        byte diff = (byte) 0x00;
        for (short i = 0; i < (short) ADMIN_KEY_LENGTH; i++) {
            diff |= (byte) (buffer[(short) (offset + i)] ^ adminMasterKey[i]);
        }
        if (diff != (byte) 0x00) {
            ISOException.throwIt(ISO7816.SW_SECURITY_STATUS_NOT_SATISFIED);
        }
    }
}
