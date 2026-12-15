"""Публичная страница проверки сертификата (/verify/<код>): русский и казахский.

Модуль не ходит в базу: строку сертификата ему передаёт main.py, поэтому страницу
можно проверять тестами без PostgreSQL (server/tools/test_verify_page.py).
Язык: ?lang=ru|kk, затем cookie lang (её ставит переключатель в интерфейсе),
затем первый язык заголовка Accept-Language, иначе русский.
Казахский перевод пока не вычитан носителем языка."""
import datetime as dt
import html as _html
import json
import os
import re

STATIC = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static")


def _load_titles():
    """Казахские названия курсов — из того же файла, что берёт браузер (i18n-titles.js): один источник."""
    try:
        with open(os.path.join(STATIC, "i18n-titles.js"), encoding="utf-8") as f:
            m = re.search(r"window\.KK_TITLES\s*=\s*(\{.*\})\s*;", f.read(), re.S)
        return json.loads(m.group(1)) if m else {}
    except Exception:
        return {}


TITLES = _load_titles()

# Должности из справочника (seed.py). Дублируют часть словаря интерфейса в static/i18n.js.
ROLES = {
    "Руководитель / директор медицинской организации": "Медициналық ұйымның басшысы / директоры",
    "Главный врач": "Бас дәрігер", "Заместитель главного врача": "Бас дәрігердің орынбасары",
    "Администратор": "Әкімші", "Бухгалтер": "Бухгалтер", "Врач общей практики": "Жалпы практика дәрігері",
    "Терапевт": "Терапевт", "Педиатр": "Педиатр", "Реабилитолог": "Оңалту дәрігері",
    "Кардиолог": "Кардиолог", "Офтальмолог": "Офтальмолог", "Невролог": "Невролог",
    "Хирург": "Хирург", "Гинеколог": "Гинеколог", "Лаборант": "Зертханашы", "Медицинская сестра": "Мейіргер",
}

T = {
    "ru": {
        "title": "Проверка сертификата", "status": "Статус", "valid": "действителен", "revoked": "отозван",
        "expired": "истёк", "number": "Номер", "name": "ФИО", "role": "Должность", "org": "Организация",
        "course": "Курс", "result": "Результат", "issued": "Выдан", "until": "Действителен до",
        "nf_title": "Сертификат не найден", "nf_text": "Код {code} отсутствует в реестре.",
        "lang_label": "Язык",
    },
    "kk": {
        "title": "Сертификатты тексеру", "status": "Мәртебесі", "valid": "жарамды", "revoked": "кері қайтарылған",
        "expired": "мерзімі өткен", "number": "Нөмірі", "name": "Аты-жөні", "role": "Лауазымы", "org": "Ұйым",
        "course": "Курс", "result": "Нәтиже", "issued": "Берілген күні", "until": "Жарамдылық мерзімі",
        "nf_title": "Сертификат табылмады", "nf_text": "{code} коды тізілімде жоқ.",
        "lang_label": "Тіл",
    },
}

CSS = ("<style>body{font-family:ui-sans-serif,-apple-system,Segoe UI,Roboto,sans-serif;background:#F5F7F7;"
       "color:#16232B;margin:0;padding:40px 20px;display:flex;justify-content:center}"
       ".c{background:#fff;border:1px solid #D7E0E0;border-radius:12px;padding:32px;max-width:560px;width:100%;"
       "box-shadow:0 8px 24px -12px rgba(22,35,43,.18);position:relative}h1{font-size:20px;margin:0 0 6px;padding-right:96px}"
       ".ok{color:#2E7D53;font-weight:700}.bad{color:#B03A3A;font-weight:700}"
       "dl{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:20px 0 0;font-size:15px}"
       "dt{color:#74868D}dd{margin:0;font-weight:600;overflow-wrap:break-word;min-width:0}"
       "@media(max-width:480px){.c{padding:24px 20px}dl{grid-template-columns:1fr;gap:2px}dd{margin-bottom:10px}}"
       ".mono{font-family:ui-monospace,Menlo,monospace}"
       ".lang{position:absolute;top:24px;right:24px;display:flex;gap:4px;font-size:13px}"
       ".lang a{padding:4px 9px;border:1px solid #D7E0E0;border-radius:7px;color:inherit;text-decoration:none}"
       ".lang a[aria-current=true]{background:#16232B;color:#fff;border-color:#16232B}"
       "@media(prefers-color-scheme:dark){body{background:#0F171C;color:#E7EDEE}"
       ".c{background:#16212A;border-color:#2A3A44}dt{color:#7D8F97}.lang a{border-color:#2A3A44}"
       ".lang a[aria-current=true]{background:#E7EDEE;color:#0F171C;border-color:#E7EDEE}}</style>")


def pick_lang(query_lang=None, cookie_lang=None, accept_language=None):
    """ru или kk: параметр ?lang, затем cookie, затем первый язык браузера."""
    for v in (query_lang, cookie_lang):
        if v in ("ru", "kk"):
            return v
    first = (accept_language or "").split(",")[0].strip().lower()
    return "kk" if first.startswith("kk") else "ru"


def _e(v):
    return _html.escape(str(v), quote=True)


def _page(lang, body):
    t = T[lang]
    sw = "".join(f'<a href="?lang={k}" hreflang="{k}"{" aria-current=true" if k == lang else ""}>{n}</a>'
                 for k, n in (("ru", "Рус"), ("kk", "Қаз")))
    return ('<!doctype html>'
            f'<html lang="{lang}"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{_e(t["title"])}</title>{CSS}</head><body>'
            f'<div class="c"><div class="lang" role="group" aria-label="{_e(t["lang_label"])}">{sw}</div>{body}</div>'
            '</body></html>')


def render(row, code, lang="ru", today=None):
    """Возвращает (html, http_status). row — строка сертификата из базы или None."""
    lang = lang if lang in T else "ru"
    t = T[lang]
    if not row:
        return _page(lang, f'<h1>{_e(t["nf_title"])}</h1>'
                           f'<p>{t["nf_text"].format(code=f"<span class=mono>{_e(code)}</span>")}</p>'), 404
    today = today or dt.date.today()
    valid = (not row["revoked"]) and row["valid_until"] >= today
    status = (f'<span class="ok">{t["valid"]}</span>' if valid else
              f'<span class="bad">{t["revoked"] if row["revoked"] else t["expired"]}</span>')
    course, role = row["course"], row["role"]
    if lang == "kk":
        course = TITLES.get(course, course)
        role = ROLES.get(role, role) if role else role
    body = (f'<h1>{_e(t["title"])}</h1><p>{_e(t["status"])}: {status}</p><dl>'
            f'<dt>{t["number"]}</dt><dd class="mono">{_e(row["code"])}</dd>'
            f'<dt>{t["name"]}</dt><dd>{_e(row["full_name"])}</dd>'
            f'<dt>{t["role"]}</dt><dd>{_e(role or "—")}</dd>'
            f'<dt>{t["org"]}</dt><dd>{_e(row["org"])}</dd>'
            f'<dt>{t["course"]}</dt><dd>{_e(course)}</dd>'
            f'<dt>{t["result"]}</dt><dd>{_e(row["pct"])}%</dd>'
            f'<dt>{t["issued"]}</dt><dd>{row["issued_at"]:%d.%m.%Y}</dd>'
            f'<dt>{t["until"]}</dt><dd>{row["valid_until"]:%d.%m.%Y}</dd></dl>')
    return _page(lang, body), 200
