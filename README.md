# RideShare
# 🚗 RideShare App (NITC Pooling Service)

A full-stack ride-sharing platform built for students. The app enables users to book rides, get pooled with others based on optimized routes, and chat directly with ride providers.

## 📦 Tech Stack

**Frontend**
- React.js
- Tailwind CSS (or your CSS framework)
- @react-google-maps/api for map features
- Socket.IO-client for real-time chat

**Backend**
- Node.js + Express
- PostgreSQL (Neon) for database
- Socket.IO for WebSocket communication
- Google Maps Directions API (for route similarity and pooling logic)

---

## Local setup with Neon

Use Node 24. Run npm ci in backend_app and frontend_app. Copy each .env.example to .env if missing. Keep .env files private.

1. In backend_app/.env set DATABASE_URL to the Neon pooled PostgreSQL URL. Keep the TLS parameters from Neon. For schema setup, optionally set DIRECT_URL to the non-pooled URL for the same branch and database.
2. From backend_app run npm run db:setup, then npm start. The setup creates users, rides, bookings and chat, with a trigger for seat counts. It does not import data from an existing database. GET http://localhost:5000/health checks connectivity and the rides table.
3. From frontend_app run npm run dev and visit http://localhost:5173. Restart servers after editing environment settings. Set FIREBASE_PROJECT_ID and FIREBASE_WEB_API_KEY in backend_app/.env and enable Email/Password in Firebase Authentication. Use a separate browser profile to test a second rider.
4. Run npm test in backend_app for isolated PGlite tests. No Neon credentials are needed for tests.

### Optional Google configuration

Set MAPS_API_KEY in backend_app/.env for Google Static Maps. The backend also uses it for Places and Directions unless GOOGLE_PLACES_API_KEY or GOOGLE_DIRECTIONS_API_KEY is set. Select two Google suggestions to see the route preview. No frontend Google key is needed.

### Deployment

Use render.yaml to run the frontend and backend as one Node web service. Configure the server environment in Render. Leave VITE_API_URL unset in production so requests use the same origin. The server exposes Firebase web configuration to the Firebase client and verifies Firebase ID tokens before handling ride and map requests.

## Finding a shared ride

Choose two Google suggestions and select a route. Search returns matching names and compatible listings with seats on that date. For nearby matches the server checks that both stops are within 5 km of the driver's route, in travel order, and that intermediate points follow the same corridor. Check the suggested meeting points with the driver. Typed locations without directions use name matching.

## Chat and ride management

Open Chat after booking to message the driver. Drivers can select a passenger in Chat or My rides > Driver dashboard. Each booking has a separate conversation. Cancelling the booking or listing also removes its messages. The Profile page contains display name, email, password and account controls.

# Future Improvements
Push notifications
In-app payment integration
Ride rating system
Location tracking of rides in real time
PWA support for offline functionality

# Contributers
Muhammed Ismayil
