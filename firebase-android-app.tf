terraform {
  required_providers {
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 7.31"
    }
  }
}

provider "google-beta" {
  project = "htu-ims-db84d"
}

resource "google_firebase_android_app" "app" {
  provider = google-beta

  project      = "htu-ims-db84d"
  display_name = "App with API Key"
  package_name = "com.api.app"
  api_key_id   = "test-api-key"
}
