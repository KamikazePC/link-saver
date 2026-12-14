# Chrome Web Store listing

Paste each section into the matching field of the developer dashboard
(https://chrome.google.com/webstore/devconsole).

## Package

`dist/stash-<version>.zip`. Build it with `powershell -ExecutionPolicy Bypass -File store\pack.ps1`.

## Store listing tab

**Name** (taken from the manifest): Stash

**Summary** (taken from the manifest, 132 characters at most):
Save anything worth keeping and find it again without remembering where. Everything stays on your computer.

**Category:** Productivity → Tools

**Language:** English

**Description:**

```
Stash is a quiet place for everything you mean to come back to: articles, videos, recipes, tools, things to buy.

SAVE IN ONE MOVE
Click the toolbar button or press Alt+Shift+S. Press Alt+Shift+K to save without opening anything. The icon answers with ✓ when it's saved and ★ when it's already in your library.

STASH FILLS IN THE DETAILS
The title, the site, the date, a picture of the page, and what kind of thing it is: Read, Watch, Look, Listen, Use or Buy. Change any of them in one tap.

COLLECTIONS ARE FOLDERS
File a save into as many collections as you like. Open a folder and its saves fan out like pages. Click one to pull it out and read your note.

FIND IT AGAIN
Search titles, sites, notes and collections, ignoring case and accents. Every result says where it matched. Filter by kind, collection, site or month, and pin favourites to the top.

NEVER SAVED TWICE
Open Stash on a page you already saved and it shows when you saved it, how often you've opened it, and your note.

UNDO, NOT "ARE YOU SURE?"
Deleting shows an Undo button instead of a warning. Deleting a collection never deletes its saves.

PRIVATE BY DESIGN
No account, no server, no tracking. Your library is kept on your computer, and Stash reads a tab only when you ask it to.
```

**Icon:** icons/icon128.png

**Screenshots** (1280×800): store/screenshot-1.png to store/screenshot-5.png

**Small promo tile** (440×280): store/promo-small.png

**Marquee promo tile** (1400×560, optional): store/promo-marquee.png

**Homepage URL:** https://github.com/KamikazePC/link-saver

**Support URL:** https://github.com/KamikazePC/link-saver/issues

## Privacy practices tab

**Single purpose:**
Save web pages to a personal library on your computer, then organise and find them again.

**Permission justifications:**

- activeTab: When you click the toolbar button or press a Stash shortcut, Stash reads the current tab's address and title and takes a picture of the visible page, so it can save them. It has no access to any other tab.
- storage: Keeps your library (saves, collections, notes and preview pictures) on your computer.
- unlimitedStorage: Preview pictures need more than the 10 MB Chrome allows by default, about 200 saves with pictures.
- Host permissions (optional, https://*/* and http://*/*): Asked for only when you press "Add pictures" in the library. Stash downloads the preview image each saved site publishes, then removes the access straight away.

**Remote code:** No, I am not using remote code.

**Data usage.** Tick these, because Stash handles them (it keeps them on the computer and never sends them anywhere):

- Web history (the addresses and titles of the pages you save)
- Website content (the preview picture of each saved page)

Then tick all three statements:

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://github.com/KamikazePC/link-saver/blob/main/PRIVACY.md

## Distribution tab

**Visibility:** Public. Choose Unlisted to share it only by link while you test.

**Regions:** All regions.
