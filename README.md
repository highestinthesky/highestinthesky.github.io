# highestinthesky.github.io

My personal site: who I am, what I've built, and how it all connects.

**[highestinthesky.github.io](https://highestinthesky.github.io/)**

![The project graph: my bubble in the middle, with every repo floating around it](data/preview.jpg)

You start inside my bubble. Scroll through my intro and the past year of contributions, and the camera pulls out to a 3D graph of every repo I work on. Drag to turn it, and click a repo for my notes, its commits, the code and the live site.

## Reading the graph

- Every dot inside a bubble is one of my commits.
- Bubbles shrink when I haven't committed in a while.
- Repos I care about more right now sit closer to the middle.
- Lines join repos that use each other, share data or are related.

A few private repos are on there too. They show a short description, my notes and a commit chart, but no code.

## Running it

You need Node 22 or newer.

```bash
npm start
```

This serves the site at `http://localhost:8383`. When it runs locally, I can type my intro and notes right on the page, and they save to `data/`.

## Updating it

GitHub refreshes commits, contributions and new public repos every six hours, and screenshots every Monday. I set the rest by hand:

| File | What it sets |
| --- | --- |
| `data/intro.json` | My intro and links |
| `data/notes/` | My notes, one file per repo |
| `data/connections.json` | Links between repos, how close each one sits, and which private or team repos to show |

To refresh everything by hand, private repos included, sign in to the [GitHub CLI](https://cli.github.com) and run:

```bash
npm run update
```

It's plain HTML, CSS and JavaScript, with [three.js](https://threejs.org) for the 3D.
