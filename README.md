# Thermal Comfort Viewer

A web page that shows raw thermal comfort CSVs. Each CSV holds the Corrected Operative Temperature of every grid point for every hour of the year. The page draws the Intensity, Frequency and Affected area maps, the heatmap, the hourly maps, the hourly annual maps and side-by-side comparisons.

Open the page, then click **+ Add files** and choose one or more CSVs. The CSVs are read inside your browser: they are never uploaded. Your customization is saved in your browser.

## Publish on GitHub Pages

1. On github.com, create a new repository, for example `thermal-comfort-viewer`.
2. Upload everything in this folder, including the `tool` folder and the hidden `.nojekyll` file. Put it at the top level of the repository.
3. In the repository, go to **Settings → Pages**. Under "Build and deployment", choose **Deploy from a branch**. Pick `main` and `/ (root)`, then click **Save**.
4. After a minute or two the page is live at `https://<your-user-or-org>.github.io/thermal-comfort-viewer/`.

On a free GitHub plan the repository must be public for Pages to work. The repository contains only the tool, with no project data.

## Updating

Don't edit these files by hand. They are generated from `view_comfort_csv.py` and the Interactive tool's `frontend` folder. After changing either one, run this in the `Interactive_tool` folder:

    py build_viewer_site.py

Then upload the new files to the repository, replacing the old ones.
