"""Public, read-only help pages, using the same privacy content as the app."""
from html import escape
import json
import os
from pathlib import Path
import re

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

router = APIRouter()
CONTENT = Path(__file__).resolve().parent / 'content'
STYLE = 'body{font:17px/1.7 system-ui,sans-serif;color:#163b3b;background:#faf8f3;margin:0}main{max-width:760px;margin:auto;padding:40px 24px}h1{line-height:1.2}h2{font-size:1.2rem;margin-top:2rem}a{color:#075e54}nav{display:flex;gap:24px}footer{margin-top:40px;border-top:1px solid #cad6d1;padding-top:20px}'


def page(name):
    data = json.loads((CONTENT / f'{name}.json').read_text())
    sections = ''.join('<section><h2>' + escape(section['heading']) + '</h2>' +
                       ''.join('<p>' + escape(text) + '</p>' for text in section['paragraphs']) + '</section>'
                       for section in data['sections'])
    address = os.getenv('AROVATE_SUPPORT_EMAIL', '').strip()
    contact = ''
    if re.fullmatch(r'[A-Za-z0-9._+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}', address):
        contact = '<p>Operator contact: <a href="mailto:' + escape(address, quote=True) + '">' + escape(address) + '</a></p>'
    document = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
                '<meta name="viewport" content="width=device-width,initial-scale=1">'
                '<title>' + escape(data['title']) + ' · AroVate</title><style>' + STYLE + '</style></head><body><main>'
                '<nav aria-label="Help pages"><a href="/privacy">Privacy</a><a href="/support">Support</a></nav>'
                '<h1>' + escape(data['title']) + '</h1><p>' + escape(data['intro']) + '</p>' + sections +
                '<footer>' + contact + '<p>AroVate · No responder dispatch</p></footer></main></body></html>')
    return HTMLResponse(document, headers={
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    })


@router.get('/privacy', response_class=HTMLResponse)
def privacy():
    return page('privacy')


@router.get('/support', response_class=HTMLResponse)
def support():
    return page('support')
