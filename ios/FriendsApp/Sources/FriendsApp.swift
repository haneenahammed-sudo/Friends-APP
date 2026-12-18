import SwiftUI

@main
struct FriendsAppMain: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}

struct ContentView: View {
    @State private var phoneNumber = "+15550000001"
    @State private var otpCode = "123456"
    @State private var token: String?
    @State private var isPremium = false
    @State private var statusMessage = ""

    var body: some View {
        if let token {
            TabView {
                RandomFriendsView(token: token, statusMessage: $statusMessage)
                    .tabItem { Label("Friends", systemImage: "phone.fill") }

                EventsView(token: token, statusMessage: $statusMessage)
                    .tabItem { Label("Events", systemImage: "calendar") }

                CelebritiesView(token: token, isPremium: $isPremium, statusMessage: $statusMessage)
                    .tabItem { Label("Celebrities", systemImage: "star.fill") }

                SupportView(token: token, statusMessage: $statusMessage)
                    .tabItem { Label("Support", systemImage: "headphones") }
            }
        } else {
            VStack(spacing: 16) {
                Text("Friends App")
                    .font(.largeTitle.bold())
                TextField("Mobile Number", text: $phoneNumber)
                    .textFieldStyle(.roundedBorder)
                    .keyboardType(.phonePad)
                TextField("OTP Code", text: $otpCode)
                    .textFieldStyle(.roundedBorder)
                    .keyboardType(.numberPad)

                HStack(spacing: 12) {
                    Button("Send OTP") {
                        Task {
                            let res = try? await APIClient.shared.post(
                                path: "/auth/request-otp",
                                body: ["phoneNumber": phoneNumber]
                            )
                            statusMessage = res?["message"] as? String ?? "OTP sent"
                        }
                    }
                    .buttonStyle(.bordered)

                    Button("Verify & Login") {
                        Task {
                            let res = try? await APIClient.shared.post(
                                path: "/auth/verify-otp",
                                body: ["phoneNumber": phoneNumber, "otpCode": otpCode]
                            )
                            if let t = res?["token"] as? String {
                                token = t
                                let user = res?["user"] as? [String: Any]
                                isPremium = user?["isPremium"] as? Bool ?? false
                            } else {
                                statusMessage = res?["error"] as? String ?? "Login failed"
                            }
                        }
                    }
                    .buttonStyle(.borderedProminent)
                }

                if !statusMessage.isEmpty {
                    Text(statusMessage).font(.footnote).foregroundColor(.orange)
                }
            }
            .padding(24)
        }
    }
}

struct RandomFriendsView: View {
    let token: String
    @Binding var statusMessage: String

    var body: some View {
        VStack(spacing: 16) {
            Text("Randomly Connect Friends").font(.title2.bold())
            Button("Start Random Audio Call") {
                Task {
                    let res = try? await APIClient.shared.post(path: "/matchmaking/join", body: [:], token: token)
                    statusMessage = "Match status: \(res?["status"] as? String ?? "UNKNOWN")"
                }
            }
            .buttonStyle(.borderedProminent)
            if !statusMessage.isEmpty { Text(statusMessage).font(.footnote) }
        }.padding()
    }
}

struct EventsView: View {
    let token: String
    @Binding var statusMessage: String

    var body: some View {
        VStack(spacing: 16) {
            Text("Location-Based Events").font(.title2.bold())
            Button("Find Nearby Events") {
                Task {
                    let res = try? await APIClient.shared.get(
                        path: "/events?lat=37.7749&lng=-122.4194&radiusKm=50",
                        token: token
                    )
                    let events = res?["events"] as? [[String: Any]] ?? []
                    statusMessage = "Found \(events.count) nearby events"
                }
            }
            .buttonStyle(.borderedProminent)
            if !statusMessage.isEmpty { Text(statusMessage).font(.footnote) }
        }.padding()
    }
}

struct CelebritiesView: View {
    let token: String
    @Binding var isPremium: Bool
    @Binding var statusMessage: String

    var body: some View {
        VStack(spacing: 16) {
            Text("Celebrities (Premium Audio/Video)").font(.title2.bold())
            Text(isPremium ? "Premium Plan Active" : "Free Plan — Upgrade to call celebrities")
            if !isPremium {
                Button("Upgrade to Premium") {
                    Task {
                        _ = try? await APIClient.shared.post(path: "/auth/upgrade-premium", body: [:], token: token)
                        isPremium = true
                        statusMessage = "Upgraded to Premium!"
                    }
                }
                .buttonStyle(.borderedProminent)
            }
            if !statusMessage.isEmpty { Text(statusMessage).font(.footnote) }
        }.padding()
    }
}

struct SupportView: View {
    let token: String
    @Binding var statusMessage: String

    var body: some View {
        VStack(spacing: 16) {
            Text("Customer Care (Call & Text)").font(.title2.bold())
            HStack(spacing: 12) {
                Button("Call Support") {
                    Task {
                        let res = try? await APIClient.shared.post(
                            path: "/support/tickets",
                            body: ["channel": "CALL", "subject": "iOS Support Call"],
                            token: token
                        )
                        let ticket = res?["ticket"] as? [String: Any]
                        statusMessage = "Support call room: \(ticket?["roomName"] as? String ?? "")"
                    }
                }.buttonStyle(.borderedProminent)

                Button("Text Support") {
                    Task {
                        _ = try? await APIClient.shared.post(
                            path: "/support/tickets",
                            body: ["channel": "TEXT", "subject": "iOS Support Chat"],
                            token: token
                        )
                        statusMessage = "Support text ticket created"
                    }
                }.buttonStyle(.bordered)
            }
            if !statusMessage.isEmpty { Text(statusMessage).font(.footnote) }
        }.padding()
    }
}
