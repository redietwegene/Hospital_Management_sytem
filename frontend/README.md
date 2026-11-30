# HMS Frontend

React + TypeScript + Vite, MUI, TanStack Query, React Router.

## Run

```bash
npm install
npm run dev      # http://localhost:5173 — proxies /api to the backend on :3000
npm run build    # type-check and build to dist/
npm run lint
```

Start the backend first (see `../backend/README.md`).

## Structure

```
src/
  app/          providers, router (+ auth/permission guards), theme
  components/   layout (sidebar, top bar, navigation config), common, dialogs
  services/http API client: in-memory access token, single-flight refresh via httpOnly cookie
  modules/      one folder per backend module (auth, dashboard, users/roles, audit, …)
  types/        API response types
```

## Conventions

- Server data goes through TanStack Query hooks in `modules/<name>/<name>.api.ts`.
- Hide what the user can't use with `useAuth().can("permission.key")`; the API enforces the same rules.
- New pages: add the route in `app/router/router.tsx` and, if it belongs in the sidebar, an entry in `components/layout/navigation.tsx`.
