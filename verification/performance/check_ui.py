"""Smoke-test the local editor in a temporary, isolated Microsoft Edge profile.
No project created. No changes saved. Close the test tab even on failure."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={"width":1280,"height":880})
    try:
        page.set_default_timeout(13000)
        page.goto('http://127.0.0.1:5194/', wait_until='domcontentloaded')
        page.get_by_role('button', name='使用本地测试账户').click()
        page.get_by_text('我的角色',exact=False).first.click()
        panel = page.locator('details.sm-cast')
        expect(panel).to_be_visible()
        expect(page.get_by_label('英文旁白')).to_have_value('af_heart')
        story = page.get_by_label('英文正文')
        story.fill((root/'story.txt').read_text(encoding='utf8'))
        send = page.get_by_role('button',name='生成 30 秒视频')
        expect(send).to_be_enabled()
        page.get_by_label('主角帽子').select_option('beanie')
        page.get_by_label('主角配色').select_option('denim')
        page.get_by_label('配角帽子').select_option('cap')
        page.get_by_label('配角配色').select_option('honey')
        panel.get_by_role('checkbox',name='眼镜').first.check()
        panel.get_by_role('checkbox',name='眼镜').last.uncheck()
        page.get_by_label('在双人交谈的镜头中加入配角').check()
        page.get_by_label('英文旁白').select_option('am_michael')
        expect(send).to_be_disabled()
        expect(panel.get_by_role('button',name='保存为默认角色')).to_be_enabled()
        panel.screenshot(path=root/'editor.png')
        page.set_viewport_size({"width":390,"height":860})
        panel.screenshot(path=root/'editor-mobile.png')
        page.get_by_role('button',name='撤销修改').click()
        expect(page.get_by_label('英文旁白')).to_have_value('af_heart')
        expect(send).to_be_enabled()
        print('PASS Microsoft Edge', browser.version, 'local login, edit, draft guard, undo, mobile and desktop')
    finally:
        page.close()
        browser.close()
