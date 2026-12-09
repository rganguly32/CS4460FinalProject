# CS4460FinalProject
CS 4460 Lab 6: an alluvial diagram of how daily social media use, sleep quality, and GPA relate, built with D3 v5 (the version used in the labs).

## Running the code

The page loads a CSV file, so it has to be served from a local web server (opening `index.html` directly won't work).

1. Open a terminal and `cd` into this folder (`CS4460FinalProject`).
2. Start a server:
   ```bash
   python3 -m http.server 8080
   ```
3. Open http://localhost:8080 in Chrome.
4. Stop the server with Ctrl + C.

If changes don't show up, hard-refresh with Cmd+Shift+R (Mac) or Ctrl+Shift+R (Windows).

## Files

| File | Purpose |
|---|---|
| `index.html` | Page layout, title, SVG container, legend |
| `style.css` | Styling for boxes, labels, ribbons, legend |
| `main.js` | Loads the data, bins students, computes the alluvial layout, and draws it |
| `Social_media_impact_on_life.csv` | Dataset |

## Data source

Social media impact on life dataset, Kaggle. TODO: add the dataset title, author, and URL.

85 of the 4,500 students have no GPA and are left out of the diagram, leaving 4,415.
