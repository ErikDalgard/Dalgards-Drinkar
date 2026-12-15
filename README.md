# Dalgards Drinkar

My parents run an Instagram account where they post a cocktail each Friday. This project collects and displays all of those recipes, photos, and videos in one searchable archive.

- **Production:** [www.dalgardsdrinkar.com](https://www.dalgardsdrinkar.com)
- **Dev:** [dalgardsdrinkar-dev.dalgard-erik.workers.dev](https://dalgardsdrinkar-dev.dalgard-erik.workers.dev)


## Architecture & Key Features

* **Client-side DOM catalog:** Instead of separate server-rendered URLs per drink, `index.html` loads the entire recipe archive and performs search, filtering (spirit, theme, taste profile, favorites), sorting, and pagination directly in the DOM for instant browsing.
- **Admin panel:** Management interface (`admin.html`) backed by API key authentication (validated against a Cloudflare Worker secret) for creating, editing, and soft-deleting recipes and uploading media.
* **Edge storage:** Structured recipe data is stored in Cloudflare D1, while photos and cocktail videos are served from Cloudflare R2 bucket. 

## Project Structure

- **`client/` (Frontend):** Cloudflare Worker (`worker/index.js`) serving static assets (`public/`) and injecting environment-specific API and media URLs.
- **`api/` (Backend):** Cloudflare Worker connecting the frontend to D1 and R2, with isolated `dev` and `prod` databases and buckets.

```text
dalgardsdrinkar/
├── client/                      
│   ├── public/                  
│   │   ├── assets/              # Images, icons, and backgrounds
│   │   ├── css/                 # Stylesheets
│   │   ├── js/                  # Client-side state, filtering & rendering. 
│   │   ├── index.html           # Main recipe page & detail view
│   │   ├── admin.html           # Admin panel to manage drinks
│   │   ├── 404.html             # Custom not-found page
│   │   └── robots.txt           
│   ├── test/
│   │   ├── logic/               # Frontend logic tests
│   │   ├── browser/             # Playwright browser tests
│   │   └── server.js            # Local server for browser tests
│   ├── playwright.config.js     # Desktop and mobile test configuration
│   └── package.json             # Frontend test tools and commands
│
├── api/                         
│   ├── src/                     # API routes & logic (index.ts)
│   ├── test/                    # API tests (index.spec.ts) and test types
│   ├── vitest.config.mts         # Isolated local D1 and R2 test config
│   ├── wrangler.jsonc           # D1 and R2 configuration
│   └── ...                      # Auto-generated files (package.json, tsconfig, etc.)
│
├── .github/workflows/
│   ├── ci-cd.yml            # API and frontend CI checks & release gated deployment.
│   └── weekly-backup.yml        # Weekly backup
├── .gitignore                   # Ignores node_modules, .wrangler, etc.
├── .assetsignore                # Ignore files from Cloudflare
└── README.md
```


## Local Development & Testing

### Running Locally

* **Frontend:** Serve `client/public/` with a static server (e.g., `npx serve client/public` or VS Code Live Server).
* **Backend API:** Run the Cloudflare Worker locally against `dev` D1/R2 bindings:  
```bash
 cd api && npm run dev
 ```

### Running Tests

```bash
# Backend API tests
cd api && npm test

# Frontend logic unit tests
cd client && npm test

# Frontend Playwright browser tests (desktop & mobile)
cd client && npm run test:e2e
```

## CI/CD & Automation

- **CI/CD & tests**: GitHub Actions (`ci-cd.yaml`) runs API tests, frontend tests, and TypeScript checks on every push and pull request using isolated local D1 and R2 storage. Passing pushes to `main` deploy automatically to `dev`, and publishing a GitHub Release deploys to production.

- **Backups & recovery**: A weekly GitHub Actions workflow exports the production D1 database and backs up R2 media to Google Drive for recovery beyond Cloudflare D1 Time Travel's retention window.

- **Soft deletion**: Deleted drinks move to the admin panel's Recently Deleted view and are permanently removed after 30 days.