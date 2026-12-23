# Picture search

`index.html` finds the .xex for a given picture. Matching runs in the visitor's browser, so there is no server.

* It uses the .png and .xex files of this repository through relative links, so it works on any host that serves the whole repository, such as GitHub Pages. The empty `.nojekyll` file makes GitHub Pages serve the files as they are.
* After adding images, run `python search/build_index.py` (needs Pillow and Node.js) and commit `index.bin` and `index.json`.
* To try it locally, run `python -m http.server` in the top folder and open <http://localhost:8000/search/>.
