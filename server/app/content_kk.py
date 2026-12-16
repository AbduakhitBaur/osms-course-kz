"""Казахский перевод пояснений «На практике» и вводных текстов уроков.

Файлы server/content_kk/*.json — плоские словари {русский текст: казахский текст}. Ключ — текст
из content/content-k*.json с пробельными символами, сжатыми до одного пробела (так же ключ строит
браузер в static/i18n.js). Если русский текст в курсе поменяли, ключ перестаёт совпадать, и
пользователь видит русский оригинал: он не может получить устаревший перевод нормы.

Нормы (цитаты актов) сюда не входят: они переводятся только по официальным казахским текстам.
"""
import glob, gzip, hashlib, json, os, re

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(BASE, "content_kk")
_WS = re.compile(r"\s+")

_cache = None  # (подпись файлов, словарь, gzip-тело, etag)


def norm(s):
    return _WS.sub(" ", s.strip())


def _files():
    return sorted(glob.glob(os.path.join(DIR, "*.json")))


def load_map():
    """Объединённый словарь всех файлов (без кэша)."""
    out = {}
    for f in _files():
        with open(f, encoding="utf-8") as fh:
            out.update(json.load(fh))
    return out


def bundle():
    """(словарь, gzip-тело, etag); пересобирается, если файлы изменились."""
    global _cache
    sig = tuple((f, os.path.getmtime(f), os.path.getsize(f)) for f in _files())
    if _cache and _cache[0] == sig:
        return _cache[1:]
    m = load_map()
    raw = json.dumps(m, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    etag = '"' + hashlib.sha1(raw).hexdigest()[:16] + '"'
    _cache = (sig, m, gzip.compress(raw, 6), etag, raw)
    return _cache[1:]
