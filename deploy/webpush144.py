"""Notifications Web Push (RFC 8030 / 8291 / 8292) pour l'appli « 144 Devis ».

Chiffrement aes128gcm + signature VAPID (ES256). Dépend de python3-cryptography
(installé par deploy/setup-admin.sh). Sans cette bibliothèque, les notifications
sont simplement désactivées : le reste du site continue de marcher.
"""
import base64, hashlib, hmac, json, os, struct, sys, time, urllib.error, urllib.parse, urllib.request

try:
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    DISPONIBLE = True
except Exception:  # bibliothèque absente
    DISPONIBLE = False


def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


def ub64u(s):
    s = str(s)
    return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))


def _hkdf(salt, ikm, info, n):
    prk = hmac.new(salt, ikm, hashlib.sha256).digest()
    return hmac.new(prk, info + b'\x01', hashlib.sha256).digest()[:n]


def _point(cle_publique):
    return cle_publique.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


class Vapid:
    """Clé VAPID du serveur, créée une seule fois et gardée dans le dossier d'état."""

    def __init__(self, chemin):
        if os.path.exists(chemin):
            with open(chemin, 'rb') as f:
                self.cle = serialization.load_pem_private_key(f.read(), password=None)
        else:
            self.cle = ec.generate_private_key(ec.SECP256R1())
            pem = self.cle.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
            fd = os.open(chemin, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, 'wb') as f:
                f.write(pem)
        self.publique = b64u(_point(self.cle.public_key()))

    def jeton(self, endpoint, contact):
        u = urllib.parse.urlparse(endpoint)
        entete = b64u(json.dumps({'typ': 'JWT', 'alg': 'ES256'}, separators=(',', ':')).encode())
        corps = b64u(json.dumps({'aud': '%s://%s' % (u.scheme, u.netloc), 'exp': int(time.time()) + 12 * 3600, 'sub': contact}, separators=(',', ':')).encode())
        signe = (entete + '.' + corps).encode()
        r, s = decode_dss_signature(self.cle.sign(signe, ec.ECDSA(hashes.SHA256())))
        return entete + '.' + corps + '.' + b64u(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))


def chiffrer(abonnement, donnees, _eph=None, _sel=None):
    """Chiffre `donnees` (bytes) pour un abonnement {endpoint, keys: {p256dh, auth}} (RFC 8291)."""
    ua_pub = ub64u(abonnement['keys']['p256dh'])
    auth = ub64u(abonnement['keys']['auth'])
    cle_ua = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_pub)
    eph = _eph or ec.generate_private_key(ec.SECP256R1())
    as_pub = _point(eph.public_key())
    secret = eph.exchange(ec.ECDH(), cle_ua)
    ikm = _hkdf(auth, secret, b'WebPush: info\x00' + ua_pub + as_pub, 32)
    sel = _sel or os.urandom(16)
    cek = _hkdf(sel, ikm, b'Content-Encoding: aes128gcm\x00', 16)
    nonce = _hkdf(sel, ikm, b'Content-Encoding: nonce\x00', 12)
    chiffre = AESGCM(cek).encrypt(nonce, donnees + b'\x02', None)
    return sel + struct.pack('!IB', 4096, len(as_pub)) + as_pub + chiffre


def envoyer(vapid, abonnement, message, contact='mailto:contact@144studio.fr', ttl=86400):
    """Envoie une notification. Renvoie le code HTTP du service push (201 = reçu, 404/410 = abonnement mort)."""
    corps = chiffrer(abonnement, json.dumps(message, ensure_ascii=False).encode())
    req = urllib.request.Request(abonnement['endpoint'], data=corps, method='POST', headers={
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'aes128gcm',
        'TTL': str(ttl),
        'Urgency': 'high',
        'Authorization': 'vapid t=%s, k=%s' % (vapid.jeton(abonnement['endpoint'], contact), vapid.publique),
    })
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status
    except urllib.error.HTTPError as e:
        sys.stderr.write('Push refusé (%s) : %s\n' % (e.code, e.read()[:200]))
        return e.code
