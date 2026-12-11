# Ressources Telecom

Hub pour centraliser des ressources **réseau & télécom** : liens web, PDF, notes Markdown, tags, dossiers et parcours d’étude, avec un assistant IA qui lit les PDF.

## Stack

- **Next.js 16** (App Router) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui
- **Prisma 7** sur **MySQL** (XAMPP / Docker en local, TiDB Cloud en production)
- **NextAuth v5** : comptes email + mot de passe (bcrypt), données isolées par compte
- **Vercel Blob** pour les fichiers (disque local `public/uploads` en développement)
- **IA** : Gemini (recommandé) ou API compatible OpenAI / Groq

## Démarrage local

```bash
npm install
cp .env.example .env        # puis adapter la connexion MySQL
npm run db:up               # MySQL via Docker (ou XAMPP)
npx prisma migrate dev      # crée les tables
npm run dev
```

Ouvrir http://localhost:3000/setup pour créer le compte administrateur (ancien mot de passe : valeur de `AUTH_PASSWORD`, `admin` par défaut en local).
Données de démo : `npm run db:seed`.

## Scripts

| Script | Rôle |
|--------|------|
| `npm run dev` | Serveur de développement |
| `npm run build` | Build de production |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Nouvelle migration Prisma |
| `npm run db:seed` | Dossiers, tags et collections de démo |
| `npm run db:studio` | Prisma Studio |
| `npm run db:up` / `db:down` | MySQL Docker |

## Documentation

- [DEPLOYMENT.md](DEPLOYMENT.md) : mise en production (GitHub + Vercel + TiDB Cloud + Vercel Blob + IA)
- [GUIDE_UTILISATION.md](GUIDE_UTILISATION.md) : guide utilisateur

## Organisation du code

- `src/app/(app)` : pages de l’application · `src/app/api` : routes API
- `src/components` : interface (explorateur, ressources, IA, pages)
- `src/lib` : accès base, sessions, stockage, IA, validations
- `src/proxy.ts` : contrôle d’accès avant chaque requête
- `prisma/` : schéma, migrations, seed
