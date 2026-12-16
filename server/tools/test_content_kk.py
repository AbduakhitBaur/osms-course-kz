"""Проверки казахского перевода пояснений и вводных текстов (server/content_kk/*.json).

Запуск: python -m pytest -q server/tools/test_content_kk.py
Без базы данных: сверяет словарь с server/content/content-k*.json.
"""
import glob, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.dirname(HERE)
sys.path.insert(0, SERVER)
from app import content_kk  # noqa: E402

NUM = re.compile(r"\d+(?:[.,]\d+)*")
KK_LETTERS = re.compile(r"[әіңғүұқөһӘІҢҒҮҰҚӨҺ]")
RU_WORDS = re.compile(r"(?<![А-Яа-яӘәІіҢңҒғҮүҰұҚқӨөҺһ])(?:для|при|или|что|если|также|который|которые|является|только|после|должен|должны)(?![А-Яа-яӘәІіҢңҒғҮүҰұҚқӨөҺһ])")  # служебные русские слова (в казахском их нет)


def source_texts():
    """Все пояснения и вводные тексты курсов в нормализованном виде."""
    out = set()
    for f in sorted(glob.glob(os.path.join(SERVER, "content", "content-k*.json"))):
        with open(f, encoding="utf-8") as fh:
            d = json.load(fh)
        for a in d["acts"].values():
            out.add(content_kk.norm(a["title"]))   # названия актов (казахские — официальные, с «Әділет»)
        for l in d["lessons"]:
            if l.get("intro"):
                out.add(content_kk.norm(l["intro"]))
            for c in l.get("cards") or []:
                if c.get("plain"):
                    out.add(content_kk.norm(c["plain"]))
    return out


def digits(s):
    return sorted(n.replace(",", ".") for n in NUM.findall(s.replace(" ", "").replace(" ", "")))


def test_dictionary_not_empty_and_normalized():
    m = content_kk.load_map()
    assert m, "словарь перевода пуст"
    for ru, kk in m.items():
        assert ru == content_kk.norm(ru), f"ключ не нормализован: {ru[:60]!r}"
        assert isinstance(kk, str) and kk.strip(), f"пустой перевод: {ru[:60]!r}"


def test_no_stale_keys():
    """Ключ без исходного текста в курсах — значит текст правили и перевод пора обновить."""
    stale = set(content_kk.load_map()) - source_texts()
    assert not stale, f"{len(stale)} устаревших ключей, например: {sorted(stale)[0][:80]!r}"


def test_coverage():
    src = source_texts()
    miss = src - set(content_kk.load_map())
    assert len(miss) <= len(src) * 0.01, f"не переведено {len(miss)} из {len(src)}, например: {sorted(miss)[0][:80]!r}"


def test_translation_looks_kazakh():
    bad = []
    for ru, kk in content_kk.load_map().items():
        if len(ru) > 40 and not KK_LETTERS.search(kk):
            bad.append(("нет казахских букв", ru))
        if RU_WORDS.search(kk):
            bad.append(("русские слова: " + RU_WORDS.search(kk).group(0), ru))
    assert not bad, f"{len(bad)} подозрительных, например: {bad[0][0]}: {bad[0][1][:80]!r}"


def test_numbers_preserved():
    bad = [ru for ru, kk in content_kk.load_map().items() if digits(ru) != digits(kk)]
    assert not bad, f"{len(bad)} переводов с другими числами, например: {bad[0][:80]!r}"


def test_no_markup_or_runaway_length():
    for ru, kk in content_kk.load_map().items():
        assert kk.count("<") == ru.count("<") and kk.count(">") == ru.count(">"), f"знаки < > не как в оригинале: {ru[:60]!r}"
        assert len(kk) <= len(ru) * 3.2 + 40, f"перевод слишком длинный: {ru[:60]!r}"
        assert len(kk) >= len(ru) * 0.3, f"перевод слишком короткий: {ru[:60]!r}"


def test_bundle_gzip_and_etag():
    import gzip
    m, gz, etag, raw = content_kk.bundle()
    assert json.loads(gzip.decompress(gz).decode("utf-8")) == m == json.loads(raw.decode("utf-8"))
    assert etag.startswith('"') and etag.endswith('"')
    assert content_kk.bundle()[2] == etag  # без изменений файлов ETag тот же


def source_norms():
    """Цитаты норм из карточек уроков в нормализованном виде."""
    out = set()
    for f in sorted(glob.glob(os.path.join(SERVER, "content", "content-k*.json"))):
        with open(f, encoding="utf-8") as fh:
            d = json.load(fh)
        for l in d["lessons"]:
            for c in l.get("cards") or []:
                if c.get("norm"):
                    out.add(content_kk.norm(c["norm"]))
    return out


def test_norms_not_stale_and_not_duplicated():
    n = content_kk.load_norms()
    src = source_norms()
    for kind in ("q", "p"):
        stale = set(n[kind]) - src
        assert not stale, f"norms {kind}: {len(stale)} устаревших цитат, например {sorted(stale)[0][:80]!r}"
    assert not (set(n["q"]) & set(n["p"])), "цитата одновременно в q и p"


def test_norms_official_text_sanity():
    n = content_kk.load_norms()
    for kind in ("q", "p"):
        for ru, kk in n[kind].items():
            assert kk == content_kk.norm(kk) and kk, f"пустой/ненормализованный текст: {ru[:60]!r}"
            if len(ru) > 60:
                assert KK_LETTERS.search(kk), f"нет казахских букв: {ru[:60]!r}"
    for ru, kk in n["q"].items():
        assert sorted(re.findall(r"\d", ru)) == sorted(re.findall(r"\d", kk)), f"цифры в цитате и официальном тексте разные: {ru[:60]!r}"
        assert 0.6 <= len(kk) / len(ru) <= 1.6, f"длина текста не похожа на перевод: {ru[:60]!r}"


def test_norms_coverage_is_reported():
    """Часть цитат осталась без официального казахского текста (старая редакция акта, расхождение версий): они идут по-русски."""
    n = content_kk.load_norms()
    src = source_norms()
    done = len(set(n["q"]) | set(n["p"]))
    assert done >= len(src) * 0.8, f"казахский текст есть только у {done} из {len(src)} цитат"
