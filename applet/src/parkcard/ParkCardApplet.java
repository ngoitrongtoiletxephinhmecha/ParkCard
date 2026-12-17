package parkcard;

import javacard.framework.*;
import javacard.security.*;
import javacardx.crypto.Cipher;

/** ParkSmart 3.0. All APDUs are short. No allocation during process(). */
public class ParkCardApplet extends Applet {
    private static final short DENIED = (short)0x6982, BLOCKED = (short)0x6983,
        REUSED = (short)0x6984, STATE = (short)0x6985, CHANGE = (short)0x6986,
        INVALID = (short)0x6A80, PARAM = (short)0x6A86, LENGTH = (short)0x6700;
    private static final short ZERO = 0, BLOCK = 16, SIZE = 128, CHUNK = 192;
    private final OwnerPIN userPin = new OwnerPIN((byte)3, (byte)8);
    private final OwnerPIN adminPin = new OwnerPIN((byte)5, (byte)8);
    private final byte[] cardSalt = new byte[8], aesIv = new byte[16],
        wrappedDekByPin = new byte[16], wrappedDekByAdmin = new byte[16],
        header = new byte[20], encryptedCustomerData = new byte[128],
        avatarIv = new byte[16], encryptedAvatarData = new byte[6144];
    // Salted verifiers for the current PIN and its two predecessors.
    private final byte[] pinHistory = new byte[60];
    private short avatarPlainLen, keyWrapVersion;
    private boolean mustChangePin, dataReady;
    private final byte[] input, scratch, sessionDek, sig, out, setupPuk;
    private final short[] upload;
    private final MessageDigest sha1 = MessageDigest.getInstance(MessageDigest.ALG_SHA, false);
    private final RandomData rng = RandomData.getInstance(RandomData.ALG_SECURE_RANDOM);
    private final AESKey aes = (AESKey)KeyBuilder.buildKey(KeyBuilder.TYPE_AES_TRANSIENT_DESELECT, KeyBuilder.LENGTH_AES_128, false);
    private final Cipher ecb = Cipher.getInstance(Cipher.ALG_AES_BLOCK_128_ECB_NOPAD, false);
    private final Cipher cbc = Cipher.getInstance(Cipher.ALG_AES_BLOCK_128_CBC_NOPAD, false);
    private final KeyPair rsa;
    private final Signature signer = Signature.getInstance(Signature.ALG_RSA_SHA_PKCS1, false);

    private ParkCardApplet() {
        input = ram(CHUNK);
        out = ram((short)208);
        scratch = ram((short)124);
        sessionDek = ram(BLOCK);
        setupPuk = ram((short)8);
        sig = ram(SIZE);
        upload = JCSystem.makeTransientShortArray((short)2, JCSystem.CLEAR_ON_DESELECT);
        Util.arrayFillNonAtomic(input, ZERO, (short)8, (byte)'9');
        adminPin.update(input, ZERO, (byte)8);
        clear(input);
        KeyPair pair;
        try { pair = new KeyPair(KeyPair.ALG_RSA, KeyBuilder.LENGTH_RSA_1024); }
        catch (CryptoException e) { pair = new KeyPair(KeyPair.ALG_RSA_CRT, KeyBuilder.LENGTH_RSA_1024); }
        rsa = pair;
        register();
    }

    public static void install(byte[] data, short offset, byte length) { new ParkCardApplet(); }
    private byte[] ram(short len) { return JCSystem.makeTransientByteArray(len, JCSystem.CLEAR_ON_DESELECT); }
    private void clear(byte[] b) { Util.arrayFillNonAtomic(b, ZERO, (short)b.length, (byte)0); }
    private void check(boolean ok, short sw) { if (!ok) ISOException.throwIt(sw); }
    public void deselect() { logout(); }
    private void logout() {
        userPin.reset();
        adminPin.reset();
        clear(sessionDek);
        clear(setupPuk);
        clear(sig);
        aes.clearKey();
        upload[0] = 0;
    }

    // HMAC uses pad [0..63], U [64..83], inner [84..103], T [104..123].
    private void pad(short off, short len, byte mask) {
        Util.arrayFillNonAtomic(scratch, ZERO, (short)64, mask);
        for (short i = 0; i < len; i++) scratch[i] ^= input[(short)(off+i)];
        sha1.update(scratch, ZERO, (short)64);
    }
    private void deriveKek(short off, short len) {
        clear(scratch);
        Util.arrayCopyNonAtomic(cardSalt, ZERO, scratch, (short)64, (short)8);
        scratch[75] = 1;
        for (short round = 0; round < 100; round++) {
            pad(off, len, (byte)0x36);
            sha1.doFinal(scratch, (short)64, round == 0 ? (short)12 : (short)20, scratch, (short)84);
            pad(off, len, (byte)0x5C);
            sha1.doFinal(scratch, (short)84, (short)20, scratch, (short)64);
            for (short k = 0; k < BLOCK; k++) scratch[(short)(104+k)] ^= scratch[(short)(64+k)];
        }
        aes.setKey(scratch, (short)104);
        clear(scratch);
    }
    private void wrap(short off, short len, byte[] wrapped, boolean decrypt) {
        deriveKek(off, len);
        ecb.init(aes, decrypt ? Cipher.MODE_DECRYPT : Cipher.MODE_ENCRYPT);
        if (decrypt) ecb.doFinal(wrapped, ZERO, BLOCK, sessionDek, ZERO);
        else {
            ecb.doFinal(sessionDek, ZERO, BLOCK, scratch, ZERO);
            Util.arrayCopy(scratch, ZERO, wrapped, ZERO, BLOCK);
            clear(scratch);
        }
        aes.clearKey();
    }
    private void crypt(boolean encrypt, byte[] iv, short ivOff, byte[] src, short off, short len, short dest) {
        aes.setKey(sessionDek, ZERO);
        cbc.init(aes, encrypt ? Cipher.MODE_ENCRYPT : Cipher.MODE_DECRYPT, iv, ivOff, BLOCK);
        cbc.doFinal(src, off, len, out, dest);
        aes.clearKey();
    }

    private void digits(short start, short len) {
        for (short i = start; i < (short)(start+len); i++)
            check(input[i] >= '0' && input[i] <= '9', INVALID);
    }
    private void pinFormat(short start, short n) {
        check(n >= 4 && n <= 8, INVALID);
        digits(start, n);
    }
    private void authenticate(boolean admin, short off, short len) {
        if (!admin) logout();
        OwnerPIN target = admin ? adminPin : userPin;
        check(target.getTriesRemaining() > 0, BLOCKED);
        if (admin) check(len == 8, LENGTH);
        else check(keyWrapVersion != 0, STATE);
        pinFormat(off, len);
        if (!target.check(input, off, (byte)len)) {
            logout();
            byte remaining = target.getTriesRemaining();
            ISOException.throwIt(remaining == 0 ? BLOCKED : (short)(0x63C0 | remaining));
        }
        if (keyWrapVersion != 0) wrap(off,len,admin ? wrappedDekByAdmin : wrappedDekByPin,true);
        if (admin) Util.arrayCopyNonAtomic(input, off, setupPuk, ZERO, (short)8);
    }
    private void access(boolean admin) {
        check(keyWrapVersion != 0, STATE);
        if (adminPin.isValidated()) return;
        check(!admin && userPin.isValidated(), DENIED);
        check(!mustChangePin, CHANGE);
    }
    private void setup(short p, short n) {
        check(p <= 1, PARAM);
        short off = p == 1 ? (short)8 : ZERO;
        check(n == (short)(off+6), LENGTH);
        if (p == 1) authenticate(true,ZERO,(short)8);
        check(adminPin.isValidated(), DENIED);
        check(p == 1 || keyWrapVersion == 0, STATE);
        for (short i = 0; i < 6; i++) check(input[(short)(off+i)] == (byte)('1'+i), INVALID);
        dataReady = false;
        avatarPlainLen = keyWrapVersion = upload[0] = 0;
        clear(header); clear(encryptedCustomerData); clear(encryptedAvatarData); clear(avatarIv);
        rng.generateData(cardSalt,ZERO,(short)8);
        rng.generateData(aesIv,ZERO,BLOCK);
        rng.generateData(sessionDek,ZERO,BLOCK);
        rsa.genKeyPair();
        clear(pinHistory);
        pinDigest(off,(short)6);
        Util.arrayCopyNonAtomic(scratch,ZERO,pinHistory,ZERO,(short)20);
        userPin.update(input,off,(byte)6);
        userPin.resetAndUnblock();
        wrap(off,(short)6,wrappedDekByPin,false);
        Util.arrayCopyNonAtomic(setupPuk,ZERO,input,ZERO,(short)8);
        wrap(ZERO,(short)8,wrappedDekByAdmin,false);
        clear(setupPuk);
        mustChangePin = true;
        keyWrapVersion = 1;
    }

    private void pinDigest(short off, short len) {
        deriveKek(off,len);
        aes.getKey(scratch,ZERO);
        aes.clearKey();
        sha1.doFinal(scratch,ZERO,BLOCK,scratch,(short)20);
        Util.arrayCopyNonAtomic(scratch,(short)20,scratch,ZERO,(short)20);
    }
    private void replaceSecret(boolean admin, short off, short n, boolean force) {
        if (!admin) {
            pinDigest(off,n);
            if (!force) {
                check(Util.arrayCompare(scratch,ZERO,pinHistory,(short)20,(short)20) != 0 &&
                      Util.arrayCompare(scratch,ZERO,pinHistory,(short)40,(short)20) != 0, (short)0x6A89);
            }
        }
        JCSystem.beginTransaction();
        if (!admin && Util.arrayCompare(scratch,ZERO,pinHistory,ZERO,(short)20) != 0) {
            Util.arrayCopy(pinHistory,ZERO,pinHistory,(short)20,(short)40);
            Util.arrayCopy(scratch,ZERO,pinHistory,ZERO,(short)20);
        }
        wrap(off,n,admin ? wrappedDekByAdmin : wrappedDekByPin,false);
        if (admin) adminPin.update(input,off,(byte)n);
        else {
            userPin.update(input,off,(byte)n);
            mustChangePin = force;
            keyWrapVersion = keyWrapVersion == 32767 ? (short)1 : (short)(keyWrapVersion+1);
        }
        JCSystem.commitTransaction();
        if (force || admin) logout();
        else userPin.check(input,off,(byte)n);
    }
    private void changePin(short n) {
        check(n >= 10, LENGTH);
        short old = input[0];
        check(old >= 4 && old <= 8, INVALID);
        short next = input[(short)(old+1)], off = (short)(old+2);
        check((short)(off+next) == n, LENGTH);
        pinFormat(off,next);
        authenticate(false,(short)1,old);
        check(old != next || Util.arrayCompare(input,(short)1,input,off,next) != 0, REUSED);
        replaceSecret(false,off,next,false);
    }
    private void unblock(short n) {
        check(keyWrapVersion != 0, STATE);
        if (n != 8) pinFormat((short)8,(short)(n-8));
        authenticate(true,ZERO,(short)8);
        if (n > 8) replaceSecret(false,(short)8,(short)(n-8),true);
        userPin.resetAndUnblock();
        logout();
    }

    private void status() {
        out[0] = 3; out[1] = 0; out[2] = 3;
        out[3] = out[8] = flag(keyWrapVersion != 0);
        out[4] = flag(userPin.isValidated());
        out[5] = userPin.getTriesRemaining();
        out[6] = flag(dataReady);
        out[7] = flag(out[5] == 0);
        out[9] = flag(rsa.getPrivate()!=null && rsa.getPrivate().isInitialized());
        out[10] = flag(mustChangePin);
        out[11] = flag(adminPin.isValidated());
        out[12] = adminPin.getTriesRemaining();
        out[13] = flag(avatarPlainLen > 0);
    }
    private byte flag(boolean value) { return value ? (byte)1 : (byte)0; }

    // Convert a big-endian unsigned date to decimal digits using only shorts.
    private void date(short off, short base) {
        for (short i=0; i<32; i++) {
            short carry = (short)((input[(short)(off+(i>>3))] >> (7-(i&7))) & 1);
            for (short j=(short)(base+7); j>=base; j--) {
                short d = (short)(scratch[j]*2+carry);
                scratch[j] = (byte)(d%10);
                carry = (short)(d/10);
            }
            check(carry==0, INVALID);
        }
        calendar(base);
    }
    private void calendar(short b) {
        short y=0;
        for (short i=0; i<4; i++) y=(short)(y*10+scratch[(short)(b+i)]);
        short m=(short)(scratch[(short)(b+4)]*10+scratch[(short)(b+5)]);
        short d=(short)(scratch[(short)(b+6)]*10+scratch[(short)(b+7)]);
        short last=31;
        if (m==2) last=(y%4==0 && (y%100!=0 || y%400==0)) ? (short)29 : (short)28;
        if (m==4 || m==6 || m==9 || m==11) last=30;
        check(y>=1920 && m>=1 && m<=12 && d>=1 && d<=last,INVALID);
    }
    // BEGIN LETTER TABLE
    // Unicode 17.0, generated by applet/test/generate-letters.cjs. Inclusive ranges, low word biased by -32768.
    private static final short[] PLANE = {0,754,1352,1364,1368};
    private static final short[] LETTERS = {
        -32703,-32678,-32671,-32646,-32598,-32598,-32587,-32587,-32582,-32582,-32576,-32554,-32552,-32522,-32520,-32063,
        -32058,-32047,-32032,-32028,-32020,-32020,-32018,-32018,-31888,-31884,-31882,-31881,-31878,-31875,-31873,-31873,
        -31866,-31866,-31864,-31862,-31860,-31860,-31858,-31839,-31837,-31755,-31753,-31615,-31606,-31441,-31439,-31402,
        -31399,-31399,-31392,-31352,-31280,-31254,-31249,-31246,-31200,-31158,-31122,-31121,-31119,-31021,-31019,-31019,
        -31003,-31002,-30994,-30993,-30982,-30980,-30977,-30977,-30960,-30960,-30958,-30929,-30899,-30811,-30799,-30799,
        -30774,-30742,-30732,-30731,-30726,-30726,-30720,-30699,-30694,-30694,-30684,-30684,-30680,-30680,-30656,-30632,
        -30624,-30614,-30608,-30585,-30583,-30577,-30560,-30519,-30460,-30407,-30403,-30403,-30384,-30384,-30376,-30367,
        -30351,-30336,-30331,-30324,-30321,-30320,-30317,-30296,-30294,-30288,-30286,-30286,-30282,-30279,-30275,-30275,
        -30258,-30258,-30244,-30243,-30241,-30239,-30224,-30223,-30212,-30212,-30203,-30198,-30193,-30192,-30189,-30168,
        -30166,-30160,-30158,-30157,-30155,-30154,-30152,-30151,-30119,-30116,-30114,-30114,-30094,-30092,-30075,-30067,
        -30065,-30063,-30061,-30040,-30038,-30032,-30030,-30029,-30027,-30023,-30019,-30019,-30000,-30000,-29984,-29983,
        -29959,-29959,-29947,-29940,-29937,-29936,-29933,-29912,-29910,-29904,-29902,-29901,-29899,-29895,-29891,-29891,
        -29860,-29859,-29857,-29855,-29839,-29839,-29821,-29821,-29819,-29814,-29810,-29808,-29806,-29803,-29799,-29798,
        -29796,-29796,-29794,-29793,-29789,-29788,-29784,-29782,-29778,-29767,-29744,-29744,-29691,-29684,-29682,-29680,
        -29678,-29656,-29654,-29639,-29635,-29635,-29608,-29606,-29604,-29603,-29600,-29599,-29568,-29568,-29563,-29556,
        -29554,-29552,-29550,-29528,-29526,-29517,-29515,-29511,-29507,-29507,-29476,-29474,-29472,-29471,-29455,-29454,
        -29436,-29428,-29426,-29424,-29422,-29382,-29379,-29379,-29362,-29362,-29356,-29354,-29345,-29343,-29318,-29313,
        -29307,-29290,-29286,-29263,-29261,-29253,-29251,-29251,-29248,-29242,-29183,-29136,-29134,-29133,-29120,-29114,
        -29055,-29054,-29052,-29052,-29050,-29046,-29044,-29021,-29019,-29019,-29017,-29008,-29006,-29005,-28995,-28995,
        -28992,-28988,-28986,-28986,-28964,-28961,-28928,-28928,-28864,-28857,-28855,-28820,-28792,-28788,-28672,-28630,
        -28609,-28609,-28592,-28587,-28582,-28579,-28575,-28575,-28571,-28570,-28562,-28560,-28555,-28543,-28530,-28530,
        -28512,-28475,-28473,-28473,-28467,-28467,-28464,-28422,-28420,-28088,-28086,-28083,-28080,-28074,-28072,-28072,
        -28070,-28067,-28064,-28024,-28022,-28019,-28016,-27984,-27982,-27979,-27976,-27970,-27968,-27968,-27966,-27963,
        -27960,-27946,-27944,-27888,-27886,-27883,-27880,-27814,-27776,-27761,-27744,-27659,-27656,-27651,-27647,-27028,
        -27025,-27009,-27007,-26982,-26976,-26902,-26895,-26888,-26880,-26863,-26849,-26831,-26816,-26799,-26784,-26772,
        -26770,-26768,-26752,-26701,-26665,-26665,-26660,-26660,-26592,-26504,-26496,-26492,-26489,-26456,-26454,-26454,
        -26448,-26379,-26368,-26338,-26288,-26259,-26256,-26252,-26240,-26197,-26192,-26167,-26112,-26090,-26080,-26028,
        -25945,-25945,-25851,-25805,-25787,-25780,-25725,-25696,-25682,-25681,-25670,-25627,-25600,-25565,-25523,-25521,
        -25510,-25475,-25472,-25462,-25456,-25414,-25411,-25409,-25367,-25364,-25362,-25357,-25355,-25354,-25350,-25350,
        -25344,-25153,-25088,-24811,-24808,-24803,-24800,-24763,-24760,-24755,-24752,-24745,-24743,-24743,-24741,-24741,
        -24739,-24739,-24737,-24707,-24704,-24652,-24650,-24644,-24642,-24642,-24638,-24636,-24634,-24628,-24624,-24621,
        -24618,-24613,-24608,-24596,-24590,-24588,-24586,-24580,-24463,-24463,-24449,-24449,-24432,-24420,-24318,-24318,
        -24313,-24313,-24310,-24301,-24299,-24299,-24295,-24291,-24284,-24284,-24282,-24282,-24280,-24280,-24278,-24275,
        -24273,-24263,-24260,-24257,-24251,-24247,-24242,-24242,-24189,-24188,-21504,-21276,-21269,-21266,-21262,-21261,
        -21248,-21211,-21209,-21209,-21203,-21203,-21200,-21145,-21137,-21137,-21120,-21098,-21088,-21082,-21080,-21074,
        -21072,-21066,-21064,-21058,-21056,-21050,-21048,-21042,-21040,-21034,-21032,-21026,-20945,-20945,-20475,-20474,
        -20431,-20427,-20421,-20420,-20415,-20330,-20323,-20321,-20319,-20230,-20228,-20225,-20219,-20177,-20175,-20082,
        -20064,-20033,-19984,-19969,-19456,-12865,-12800,9356,9424,9469,9472,9740,9744,9759,9770,9771,
        9792,9838,9855,9885,9888,9957,10007,10015,10018,10120,10123,10204,10225,10241,10243,10245,
        10247,10250,10252,10274,10304,10355,10370,10419,10482,10487,10491,10491,10493,10494,10506,10533,
        10544,10566,10592,10620,10628,10674,10703,10703,10720,10724,10726,10735,10746,10750,10752,10792,
        10816,10818,10820,10827,10848,10870,10874,10874,10878,10927,10929,10929,10933,10934,10937,10941,
        10944,10944,10946,10946,10971,10973,10976,10986,10994,10996,11009,11014,11017,11022,11025,11030,
        11040,11046,11048,11054,11056,11098,11100,11113,11120,11234,11264,22435,22448,22470,22475,22523,
        30976,31341,31344,31449,31488,31494,31507,31511,31517,31517,31519,31528,31530,31542,31544,31548,
        31550,31550,31552,31553,31555,31556,31558,31665,31699,32061,32080,32143,32146,32199,32240,32251,
        32368,32372,32374,32508,32545,32570,32577,32602,32614,32702,32706,32711,32714,32719,32722,32727,
        32730,32732,-32768,-32757,-32755,-32730,-32728,-32710,-32708,-32707,-32705,-32691,-32688,-32675,-32640,-32518,
        -32128,-32100,-32096,-32048,-32000,-31969,-31955,-31936,-31934,-31927,-31920,-31883,-31872,-31843,-31840,-31805,
        -31800,-31793,-31744,-31587,-31568,-31533,-31528,-31493,-31488,-31449,-31440,-31389,-31376,-31366,-31364,-31350,
        -31348,-31342,-31340,-31339,-31337,-31327,-31325,-31311,-31309,-31303,-31301,-31300,-31296,-31245,-31232,-30922,
        -30912,-30891,-30880,-30873,-30848,-30843,-30841,-30800,-30798,-30790,-30720,-30715,-30712,-30712,-30710,-30667,
        -30665,-30664,-30660,-30660,-30657,-30635,-30624,-30602,-30592,-30562,-30496,-30478,-30476,-30475,-30464,-30443,
        -30432,-30407,-30400,-30375,-30336,-30281,-30274,-30273,-30208,-30208,-30192,-30189,-30187,-30185,-30183,-30155,
        -30112,-30084,-30080,-30052,-30016,-30009,-30007,-29980,-29952,-29899,-29888,-29867,-29856,-29838,-29824,-29807,
        -29696,-29624,-29568,-29518,-29504,-29454,-29440,-29405,-29366,-29339,-29329,-29307,-29056,-29015,-29008,-29007,
        -28990,-28985,-28928,-28900,-28889,-28889,-28880,-28859,-28816,-28799,-28752,-28732,-28704,-28682,-28669,-28617,
        -28559,-28558,-28555,-28555,-28541,-28497,-28464,-28440,-28413,-28378,-28348,-28348,-28345,-28345,-28336,-28302,
        -28298,-28298,-28285,-28238,-28223,-28220,-28198,-28198,-28196,-28196,-28160,-28143,-28141,-28117,-28097,-28096,
        -28032,-28026,-28024,-28024,-28022,-28019,-28017,-28003,-28001,-27992,-27984,-27938,-27899,-27892,-27889,-27888,
        -27885,-27864,-27862,-27856,-27854,-27853,-27851,-27847,-27843,-27843,-27824,-27824,-27811,-27807,-27776,-27767,
        -27765,-27765,-27762,-27762,-27760,-27723,-27721,-27721,-27695,-27695,-27693,-27693,-27648,-27596,-27577,-27574,
        -27553,-27551,-27520,-27473,-27452,-27451,-27449,-27449,-27264,-27218,-27176,-27173,-27136,-27089,-27068,-27068,
        -27008,-26966,-26952,-26952,-26880,-26854,-26816,-26810,-26624,-26581,-26464,-26401,-26369,-26362,-26359,-26359,
        -26356,-26349,-26347,-26346,-26344,-26321,-26305,-26305,-26303,-26303,-26208,-26201,-26198,-26160,-26143,-26143,
        -26141,-26141,-26112,-26112,-26101,-26062,-26054,-26054,-26032,-26032,-26020,-25975,-25955,-25955,-25936,-25864,
        -25664,-25632,-25600,-25592,-25590,-25554,-25536,-25536,-25486,-25457,-25344,-25338,-25336,-25335,-25333,-25296,
        -25274,-25274,-25248,-25243,-25241,-25240,-25238,-25207,-25192,-25192,-25168,-25125,-24864,-24846,-24830,-24830,
        -24828,-24816,-24814,-24781,-24656,-24656,-24576,-23655,-23424,-23229,-20592,-20496,-20480,-19409,-19391,-19386,
        -19360,-15366,-15360,-14778,-7936,-7907,-6144,-5576,-5568,-5538,-5520,-5442,-5424,-5395,-5376,-5329,
        -5312,-5309,-5277,-5257,-5251,-5233,-4800,-4756,-4544,-4481,-4448,-4424,-4421,-4397,-4352,-4278,
        -4272,-4272,-4205,-4193,-4128,-4127,-4125,-4125,-4110,-4109,-4096,3285,3327,3358,3456,3570,
        12272,12275,12277,12283,12285,12286,12288,12578,12594,12594,12624,12626,12629,12629,12644,12647,
        12656,13051,15360,15466,15472,15484,15488,15496,15504,15513,21504,21588,21590,21660,21662,21663,
        21666,21666,21669,21670,21673,21676,21678,21689,21691,21691,21693,21699,21701,21765,21767,21770,
        21773,21780,21782,21788,21790,21817,21819,21822,21824,21828,21830,21830,21834,21840,21842,22181,
        22184,22208,22210,22234,22236,22266,22268,22292,22294,22324,22326,22350,22352,22382,22384,22408,
        22410,22440,22442,22466,22468,22475,24320,24350,24357,24362,24624,24685,24832,24876,24887,24893,
        24910,24910,25232,25261,25280,25323,25808,25835,26064,26093,26096,26096,26304,26334,26336,26338,
        26340,26341,26343,26349,26352,26356,26366,26367,26592,26598,26600,26603,26605,26606,26608,26622,
        26624,26820,26880,26947,26955,26955,28160,28163,28165,28191,28193,28194,28196,28196,28199,28199,
        28201,28210,28212,28215,28217,28217,28219,28219,28226,28226,28231,28231,28233,28233,28235,28235,
        28237,28239,28241,28242,28244,28244,28247,28247,28249,28249,28251,28251,28253,28253,28255,28255,
        28257,28258,28260,28260,28263,28266,28268,28274,28276,28279,28281,28284,28286,28286,28288,28297,
        28299,28315,28321,28323,28325,28329,28331,28347,-32768,9951,9984,14365,14368,20141,20144,27616,
        27632,28253,30720,31261,-32768,-27830,-27824,-19335,
    };
    // END LETTER TABLE

    private boolean isLetter(short plane, short value) {
        if (plane>3) return false;
        short lo=PLANE[plane], hi=PLANE[(short)(plane+1)];
        short key=(short)(value ^ (short)0x8000);
        while (lo<hi) {
            short mid=(short)(((lo+hi)>>2)<<1);
            if (key<LETTERS[mid]) hi=mid;
            else if (key>LETTERS[(short)(mid+1)]) lo=(short)(mid+2);
            else return true;
        }
        return false;
    }

    private void validateRecord() {
        check(input[0]=='P' && input[1]=='S' && input[2]>=1 && input[2]<=3 && input[3]>=1 && input[3]<=4,INVALID);
        check(input[4]=='P' && input[5]=='K' && input[6]=='-' && input[15]=='-',INVALID);
        digits((short)7,(short)8); digits((short)16,(short)4);
        clear(scratch);
        for (short i=0; i<8; i++) scratch[i]=(byte)(input[(short)(7+i)]-'0');
        calendar(ZERO);
        date((short)56,(short)8); date((short)80,(short)16);
        // No RTC on Java Card. Bound dates against the issue date in the ID.
        check(Util.arrayCompare(scratch,(short)8,scratch,ZERO,(short)8)<=0 &&
            Util.arrayCompare(scratch,(short)16,scratch,ZERO,(short)8)>0,INVALID);
        short end=20;
        while (end<56 && input[end]!=0) {
            short c=(short)(input[end++] & 255);
            if (c<128) {
                check((c>='A' && c<='Z') || (c>='a' && c<='z') || c==' ',INVALID);
            } else {
                check(c>=194 && c<=244 && end<56, INVALID);
                short first=(short)(input[end]&255);
                check((c!=224 || first>=160) && (c!=237 || first<160) &&
                    (c!=240 || first>=144) && (c!=244 || first<144),INVALID);
                short extra = c<224 ? (short)1 : c<240 ? (short)2 : (short)3;
                short value=(short)(c & (0x3F >> extra)), plane=0;
                while (extra-- > 0) {
                    check(end<56 && (input[end] & 0xC0)==0x80,INVALID);
                    plane=(short)((value>>10)&63);
                    value=(short)((value<<6)|(input[end++]&63));
                }
                check(isLetter(plane,value),INVALID);
            }
        }
        check(end>=22 && input[20]!=' ' && input[(short)(end-1)]!=' ',INVALID);
        while (end<56) check(input[end++]==0,INVALID);
        digits((short)60,(short)10); digits((short)88,(short)12);
        byte prefix=input[61];
        check(input[60]=='0' && (prefix=='3'||prefix=='5'||prefix=='7'||prefix=='8'||prefix=='9')
            && input[70]==0 && input[71]==0,INVALID);
        for (short i=100; i<120; i++) check(input[i]==0,INVALID);
        check(input[84]>=1 && input[84]<=6 && input[85]>=0 && input[85]<=2 && input[72]>=0 && input[76]>=0,INVALID);
        if (!dataReady) {
            Util.setShort(scratch,ZERO,(short)0x02FA);
            Util.setShort(scratch,(short)2,(short)0xF080);
            check(Util.arrayCompare(input,(short)72,scratch,ZERO,(short)4)<=0,INVALID);
        }
        short crc=(short)0xffff;
        for (short i=0; i<126; i++) {
            crc ^= (short)(input[i]<<8);
            for (short k=0; k<8; k++) crc=(short)((crc<<1) ^ (crc<0 ? (short)0x1021 : ZERO));
        }
        check(crc==Util.getShort(input,(short)126),INVALID);
    }
    private void validateBalanceChange() {
        crypt(false,aesIv,ZERO,encryptedCustomerData,ZERO,SIZE,ZERO);
        if (Util.arrayCompare(input,(short)72,out,(short)72,(short)4)<=0) return;
        short borrow=0;
        for (short i=75;i>=72;i--) {
            short diff=(short)((input[i]&255)-(out[i]&255)-borrow);
            scratch[(short)(i-72)]=(byte)diff;
            borrow=diff<0 ? (short)1 : ZERO;
        }
        Util.setShort(scratch,(short)4,ZERO);
        Util.setShort(scratch,(short)6,(short)2000);
        Util.setShort(scratch,(short)8,(short)0x0131);
        Util.setShort(scratch,(short)10,(short)0x2D00);
        check(Util.arrayCompare(scratch,ZERO,scratch,(short)4,(short)4)>=0 &&
              Util.arrayCompare(scratch,ZERO,scratch,(short)8,(short)4)<=0,INVALID);
    }
    private void write(short p, short n) {
        check(p<=1,PARAM);
        check(n==SIZE,LENGTH);
        if (p==1) {
            check(userPin.isValidated() && dataReady,DENIED);
            check(!mustChangePin,CHANGE);
            crypt(false,aesIv,ZERO,encryptedCustomerData,ZERO,SIZE,ZERO);
            for (short i=0; i<122; i++) {
                if (i<56 || (i>=72 && i<84) || i==86 || i==87 || i>=120) check(input[i]==out[i],DENIED);
            }
        } else access(true);
        validateRecord();
        if (dataReady && p==0) validateBalanceChange();
        rng.generateData(scratch,ZERO,BLOCK);
        crypt(true,scratch,ZERO,input,ZERO,SIZE,ZERO);
        JCSystem.beginTransaction();
        Util.arrayCopy(scratch,ZERO,aesIv,ZERO,BLOCK);
        Util.arrayCopy(out,ZERO,encryptedCustomerData,ZERO,SIZE);
        Util.arrayCopy(input,ZERO,header,ZERO,(short)20);
        dataReady=true;
        JCSystem.commitTransaction();
    }
    private short padded(short n) { return (short)((n+15)&0xfff0); }
    private short avatar(boolean write, short p, short idx, short n) {
        access(write || p==2);
        check(p<=2 && idx<32,PARAM);
        short off=(short)(idx*CHUNK);
        byte[] iv=idx==0 ? avatarIv : encryptedAvatarData;
        short ivOff=idx==0 ? ZERO : (short)(off-BLOCK);
        if (p==0) {
            if (write) {
                check(n==2,LENGTH);
                short len=Util.getShort(input,ZERO);
                check(len>=5 && len<=6144,INVALID);
                avatarPlainLen=upload[1]=0;
                upload[0]=len;
                rng.generateData(avatarIv,ZERO,BLOCK);
                return ZERO;
            }
            Util.setShort(out,ZERO,avatarPlainLen);
            Util.setShort(out,(short)2,padded(avatarPlainLen));
            Util.setShort(out,(short)4,CHUNK);
            Util.setShort(out,(short)6,(short)((avatarPlainLen+191)/CHUNK));
            return 8;
        }
        short len=write ? upload[0] : avatarPlainLen;
        check(len>0,STATE);
        if (write && p==2) {
            check(upload[1]==padded(len),STATE);
            avatarPlainLen=len;
            upload[0]=0;
            return ZERO;
        }
        short count=(short)(padded(len)-off);
        check(count>0,PARAM);
        if (count>CHUNK) count=CHUNK;
        if (write) {
            check(off==upload[1] && n==count,LENGTH);
            if (idx==0) check(input[0]==(byte)0xff && input[1]==(byte)0xd8 && input[2]==(byte)0xff,INVALID);
            for (short i=0;i<n;i++) {
                short pos=(short)(off+i-len);
                if (pos==-2) check(input[i]==(byte)0xff,INVALID);
                if (pos==-1) check(input[i]==(byte)0xd9,INVALID);
                if (pos>=0) check(input[i]==0,INVALID);
            }
            crypt(true,iv,ivOff,input,ZERO,count,ZERO);
            Util.arrayCopyNonAtomic(out,ZERO,encryptedAvatarData,off,count);
            upload[1]=(short)(off+count);
            return ZERO;
        }
        if (p==2) {
            Util.arrayCopyNonAtomic(iv,ivOff,out,ZERO,BLOCK);
            return Util.arrayCopyNonAtomic(encryptedAvatarData,off,out,BLOCK,count);
        }
        crypt(false,iv,ivOff,encryptedAvatarData,off,count,ZERO);
        return count;
    }
    private void erase() {
        logout();
        keyWrapVersion=avatarPlainLen=0;
        dataReady=mustChangePin=false;
        userPin.resetAndUnblock();
        clear(encryptedCustomerData); clear(header); clear(encryptedAvatarData); clear(avatarIv);
        clear(pinHistory); clear(aesIv); clear(cardSalt); clear(wrappedDekByAdmin); clear(wrappedDekByPin);
        if (rsa.getPrivate()!=null) rsa.getPrivate().clearKey();
        if (rsa.getPublic()!=null) rsa.getPublic().clearKey();
    }
    private short receive(APDU apdu) {
        byte[] b=apdu.getBuffer();
        short n=(short)(b[ISO7816.OFFSET_LC]&255);
        check(n>0 && n<=CHUNK,LENGTH);
        short got=apdu.setIncomingAndReceive(), off=0;
        while (off<n) {
            check(got>0 && (short)(off+got)<=n,LENGTH);
            off=Util.arrayCopyNonAtomic(b,ISO7816.OFFSET_CDATA,input,off,got);
            if (off<n) got=apdu.receiveBytes(ISO7816.OFFSET_CDATA);
        }
        return n;
    }
    public void process(APDU apdu) {
        if (selectingApplet()) return;
        byte[] b=apdu.getBuffer();
        check(b[0]==(byte)0x80,ISO7816.SW_CLA_NOT_SUPPORTED);
        short p=(short)(b[2]&255), idx=(short)(b[3]&255);
        byte ins=b[1];
        check(idx==0 || ins==0x38 || ins==0x3A,PARAM);
        short size=0;
        try {
            switch (ins) {
                case 0x10: status(); size=14; break;
                case 0x20: setup(p,receive(apdu)); break;
                case 0x22: authenticate(false,ZERO,receive(apdu)); break;
                case 0x24: changePin(receive(apdu)); break;
                case 0x26: unblock(receive(apdu)); break;
                case 0x28:
                    if (p==1 && userPin.isValidated()) { adminPin.reset(); clear(setupPuk); upload[0]=0; }
                    else logout();
                    break;
                case 0x2A: authenticate(true,ZERO,receive(apdu)); break;
                case 0x2C:
                    check(receive(apdu)==16,LENGTH);
                    digits((short)8,(short)8);
                    authenticate(true,ZERO,(short)8);
                    check(Util.arrayCompare(input,ZERO,input,(short)8,(short)8)!=0,REUSED);
                    if (keyWrapVersion==0) { adminPin.update(input,(short)8,(byte)8); logout(); }
                    else replaceSecret(true,(short)8,(short)8,false);
                    break;
                case 0x30: write(p,receive(apdu)); break;
                case 0x32:
                    check(p<=1,PARAM);
                    if (p==1) size=Util.arrayCopyNonAtomic(header,ZERO,out,ZERO,(short)20);
                    else {
                        access(false); check(dataReady,STATE);
                        crypt(false,aesIv,ZERO,encryptedCustomerData,ZERO,SIZE,ZERO);
                        size=SIZE;
                    }
                    break;
                case 0x34: authenticate(true,ZERO,receive(apdu)); erase(); break;
                case 0x36:
                    access(true);
                    Util.setShort(out,ZERO,keyWrapVersion);
                    Util.arrayCopyNonAtomic(aesIv,ZERO,out,(short)2,BLOCK);
                    Util.arrayCopyNonAtomic(wrappedDekByPin,ZERO,out,(short)18,BLOCK);
                    size=Util.arrayCopyNonAtomic(encryptedCustomerData,ZERO,out,(short)34,SIZE);
                    break;
                case 0x38: avatar(true,p,idx,p==2 ? ZERO : receive(apdu)); break;
                case 0x3A: size=avatar(false,p,idx,ZERO); break;
                case 0x40: case 0x42:
                    check(rsa.getPublic()!=null && rsa.getPublic().isInitialized(),STATE);
                    RSAPublicKey pk=(RSAPublicKey)rsa.getPublic();
                    size=ins==0x40 ? pk.getModulus(out,ZERO) : pk.getExponent(out,ZERO);
                    break;
                case 0x44:
                    check(p<=2,PARAM);
                    check(rsa.getPrivate()!=null && rsa.getPrivate().isInitialized(),STATE);
                    if (p!=2) {
                        short n=receive(apdu);
                        check(n>=8 && n<=64,LENGTH);
                        signer.init(rsa.getPrivate(),Signature.MODE_SIGN);
                        signer.sign(input,ZERO,n,sig,ZERO);
                    }
                    if (p!=1) size=Util.arrayCopyNonAtomic(sig,ZERO,out,ZERO,SIZE);
                    break;
                case 0x46: authenticate(true,ZERO,receive(apdu)); rsa.genKeyPair(); break;
                default: ISOException.throwIt(ISO7816.SW_INS_NOT_SUPPORTED);
            }
            if (size>0) {
                apdu.setOutgoing();
                apdu.setOutgoingLength(size);
                apdu.sendBytesLong(out,ZERO,size);
            }
        } finally {
            clear(input); clear(out); clear(scratch);
            aes.clearKey();
        }
    }
}
