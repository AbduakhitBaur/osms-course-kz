"""Казахский перевод пояснений «На практике» и вводных текстов уроков.

Файлы server/content_kk/*.json — плоские словари {русский текст: казахский текст}. Ключ — текст
из content/content-k*.json с пробельными символами, сжатыми до одного пробела (так же ключ строит
браузер в static/i18n.js). Если русский текст в курсе поменяли, ключ перестаёт совпадать, и
пользователь видит русский оригинал: он не может получить устаревший перевод нормы.

Нормы (цитаты актов) в казахском виде — только официальные тексты с «Әділет» (norms_*.json), найденные
по точному совпадению русской цитаты в русском тексте того же акта; своих переводов норм здесь нет.
"""
import glob, gzip, hashlib, json, os, re

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(BASE, "content_kk")
_WS = re.compile(r"\s+")

TEXT_FILES = ("explanations.json", "act_titles.json")  # {русский текст: казахский}: пояснения, вводные, названия актов
NORM_FILES = {"q": "norms_exact.json", "p": "norms_point.json"}
# q — цитата нормы целиком; p — цитата была фрагментом пункта, переведён весь пункт (официальный текст «Әділет»)

_cache = {}  # имя -> (подпись файлов, данные, gzip-тело, etag, сырое тело)


def norm(s):
    return _WS.sub(" ", s.strip())


def _read(name):
    path = os.path.join(DIR, name)
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def load_map():
    """Словарь текстов: пояснения, вводные, названия актов (без кэша)."""
    out = {}
    for name in TEXT_FILES:
        out.update(_read(name))
    return out


def load_norms():
    """{'q': {...}, 'p': {...}} — официальные казахские тексты норм (без кэша)."""
    return {k: _read(name) for k, name in NORM_FILES.items()}


def _pack(key, names, loader):
    sig = tuple((n, os.path.getmtime(os.path.join(DIR, n)), os.path.getsize(os.path.join(DIR, n)))
                for n in names if os.path.exists(os.path.join(DIR, n)))
    c = _cache.get(key)
    if c and c[0] == sig:
        return c[1:]
    data = loader()
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    etag = '"' + hashlib.sha1(raw).hexdigest()[:16] + '"'
    c = _cache[key] = (sig, data, gzip.compress(raw, 6), etag, raw)
    return c[1:]


def bundle():
    """(словарь, gzip-тело, etag, сырое тело) текстов; пересобирается, если файлы изменились."""
    return _pack("t", TEXT_FILES, load_map)


def norms_bundle():
    """То же для норм."""
    return _pack("n", tuple(NORM_FILES.values()), load_norms)
