# Friends App

Multi-platform social, events, and celebrity calling platform with:
- **Backend** (`/backend`): Node.js + TypeScript + Fastify + PostgreSQL/PostGIS schema + Vitest tests
- **Web App** (`/web`): Next.js + TypeScript + Tailwind CSS (Normal User, Celebrity, Organisation, Customer Care, Super Admin)
- **Native Android** (`/android`): Kotlin + Jetpack Compose
- **Native iOS** (`/ios`): Swift + SwiftUI

## Quick Start

### 1. Start Infrastructure (PostgreSQL + PostGIS, Redis, LiveKit)
```bash
docker compose up -d
```

### 2. Run Backend API & Tests
```bash
cd backend
npm install
npm test
npm run dev
```

### 3. Run Web App
```bash
cd web
npm install
npm run dev
```

### 4. Open Native Mobile Apps
- **Android**: Open `/android` in Android Studio and run on an emulator or device.
- **iOS**: Open `/ios/Package.swift` in Xcode and run on an iOS 17+ simulator or device.
