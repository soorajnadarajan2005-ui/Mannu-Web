# Bhoomi Clay / മണ്ണ്

Production-oriented monorepo for the Bhoomi Clay natural clay e-commerce brand.

## Run locally

Frontend:

```powershell
cd frontend
npm install
npm run dev
```

Backend:

```powershell
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8001
```

Open `http://localhost:5173`. SQLite is used by default; set `DATABASE_URL` to a managed PostgreSQL URL for production.

## Environment

Copy `.env.example` to your deployment environment variables. Never commit real secrets. Configure Razorpay test credentials and the webhook secret before accepting live payments. The local application intentionally does not simulate payment success.

Default local admin values can be set with `ADMIN_EMAIL` and `ADMIN_PASSWORD`; replace the defaults before deployment.

## API

- `GET /api/health`
- `GET /api/products`
- `POST /api/enquiries/school`
- `POST /api/checkout`
- `POST /api/payments/verify`
- `POST /api/payments/webhook`
- `POST /api/auth/login`
- `GET /api/admin/dashboard`

## Verification

```powershell
cd frontend
npm run build

cd ../backend
python -m pytest -q
```

## Deployment

- Frontend: Vercel with `frontend` as the project root.
- Backend: Render or another Python host using `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- Database: managed PostgreSQL via `DATABASE_URL`.
- Set all frontend and backend environment variables in the respective hosting providers.
