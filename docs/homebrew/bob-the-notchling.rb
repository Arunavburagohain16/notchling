# Homebrew cask for Bob the Notchling. Lives in Souravdey777/homebrew-tap as Casks/bob-the-notchling.rb.
# Install (Homebrew 7 asks you to trust a third-party tap once):
#   brew tap souravdey777/tap && brew trust souravdey777/tap && brew install --cask bob-the-notchling
# On each release: bump version, and set sha256 to `shasum -a 256` of the new DMG.
cask "bob-the-notchling" do
  version "0.0.1"
  sha256 "5e3b804663ebee32f401a1bf748884b78461b69e617e3a4cf9d0d8375d91c58a"

  url "https://github.com/Souravdey777/bob-the-notchling/releases/download/v#{version}/Bob-the-Notchling-#{version}-arm64.dmg",
      verified: "github.com/Souravdey777/bob-the-notchling/"
  name "Bob the Notchling"
  desc "Furry helper in the notch that watches Claude Code, uses your Mac and talks"
  homepage "https://notchling.souravdey.space/"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on arch: :arm64
  depends_on macos: ">= :ventura"

  app "Bob the Notchling.app"

  zap trash: [
    "~/.bob",
    "~/Library/Application Support/Bob the Notchling",
    "~/Library/Preferences/com.notchling.bob.plist",
  ]

  caveats <<~EOS
    Bob the Notchling is not notarized by Apple yet, so macOS blocks the first launch.
    Right-click Bob the Notchling in Applications and choose Open, once, or run:
      xattr -dr com.apple.quarantine "#{appdir}/Bob the Notchling.app"
  EOS
end
