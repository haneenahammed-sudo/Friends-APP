// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "FriendsApp",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "FriendsApp", targets: ["FriendsApp"])
    ],
    targets: [
        .target(
            name: "FriendsApp",
            path: "FriendsApp/Sources"
        )
    ]
)
