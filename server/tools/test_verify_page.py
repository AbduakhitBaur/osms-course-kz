"""Страница проверки сертификата: язык, перевод, экранирование. Без базы данных."""
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app import verify_page as vp

TODAY = dt.date(2026, 12, 16)


def row(**kw):
    r = {"code": "LMS-K011-AB12", "pct": 92, "issued_at": dt.datetime(2026, 11, 6, 10, 0),
         "valid_until": dt.date(2027, 11, 6), "revoked": False, "full_name": "Серикбаев Ержан Оралбекович",
         "org": "ТОО «Моя Семейная амбулатория»", "course": "Прикрепление и участок", "role": "Главный врач"}
    r.update(kw)
    return r


def test_pick_lang_order():
    assert vp.pick_lang("kk", "ru", "ru") == "kk"          # параметр сильнее cookie
    assert vp.pick_lang(None, "kk", "ru") == "kk"          # cookie сильнее браузера
    assert vp.pick_lang(None, None, "kk-KZ,kk;q=0.9,ru;q=0.8") == "kk"
    assert vp.pick_lang(None, None, "ru-RU,ru;q=0.9,kk;q=0.5") == "ru"   # смотрим только первый язык
    assert vp.pick_lang("xx", "yy", None) == "ru"          # мусор → русский
    assert vp.pick_lang() == "ru"


def test_russian_page_unchanged_in_meaning():
    html, status = vp.render(row(), "LMS-K011-AB12", "ru", TODAY)
    assert status == 200 and '<html lang="ru">' in html
    for s in ("Проверка сертификата", "действителен", "Должность", "Главный врач", "Прикрепление и участок",
              "06.11.2026", "06.11.2027", "92%"):
        assert s in html


def test_kazakh_page_translates_labels_course_and_role():
    html, status = vp.render(row(), "LMS-K011-AB12", "kk", TODAY)
    assert status == 200 and '<html lang="kk">' in html
    assert "Сертификатты тексеру" in html and "жарамды" in html and "Жарамдылық мерзімі" in html
    assert "Бас дәрігер" in html                      # должность
    assert "Тіркеу және учаске" in html               # название курса из i18n-titles.js
    assert "Серикбаев Ержан Оралбекович" in html      # ФИО и организация не переводятся
    assert "ТОО «Моя Семейная амбулатория»" in html


def test_kazakh_page_unknown_course_and_role_fall_back_to_russian():
    html, _ = vp.render(row(course="Новый курс без перевода", role="Особая должность"), "X", "kk", TODAY)
    assert "Новый курс без перевода" in html and "Особая должность" in html


def test_statuses_expired_and_revoked():
    h, _ = vp.render(row(valid_until=dt.date(2026, 1, 1)), "X", "ru", TODAY)
    assert "истёк" in h and 'class="bad"' in h
    h, _ = vp.render(row(valid_until=dt.date(2026, 1, 1)), "X", "kk", TODAY)
    assert "мерзімі өткен" in h
    h, _ = vp.render(row(revoked=True), "X", "kk", TODAY)
    assert "кері қайтарылған" in h
    h, _ = vp.render(row(revoked=True), "X", "ru", TODAY)
    assert "отозван" in h


def test_not_found_is_404_in_both_languages():
    h, st = vp.render(None, "ABC", "ru")
    assert st == 404 and "Сертификат не найден" in h and "ABC" in h
    h, st = vp.render(None, "ABC", "kk")
    assert st == 404 and "Сертификат табылмады" in h and "тізілімде жоқ" in h


def test_user_data_and_code_are_escaped():
    evil = '<script>alert(1)</script>'
    h, _ = vp.render(row(full_name=evil, org=evil, role=evil, course=evil), "<b>x</b>", "ru", TODAY)
    assert "<script>alert(1)</script>" not in h and "&lt;script&gt;" in h
    h, st = vp.render(None, evil, "kk")
    assert st == 404 and "<script>alert(1)</script>" not in h


def test_language_switch_links_and_viewport():
    h, _ = vp.render(row(), "X", "kk", TODAY)
    assert 'href="?lang=ru"' in h and 'href="?lang=kk"' in h and "width=device-width" in h


def test_titles_loaded_from_static_file():
    assert len(vp.TITLES) > 300 and vp.TITLES["Прикрепление и участок"] == "Тіркеу және учаске"


def test_every_role_translation_is_present_in_browser_dictionary():
    """Должности на сервере и в браузере (static/i18n.js) переводятся одинаково."""
    js = (Path(vp.STATIC) / "i18n.js").read_text(encoding="utf-8")
    for ru, kk in vp.ROLES.items():
        assert f"'{ru}':'{kk}'" in js, ru
