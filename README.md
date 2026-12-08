# Genesys Cloud Dummy Interaction Creator

This is a static HTML app hosted via GitHub Pages to help you create dummy email interactions and evaluations for testing purposes.

## Features

- Authenticate using Genesys Cloud OAuth
- Select active agents and queues
- Input an external reference
- (Optional) Assign a published evaluation form
- Automatically disconnects the interaction after creation

## Tech Stack

- HTML / JavaScript
- Genesys Cloud Platform API
- Hosted via GitHub Pages

## Setup

1. Clone or fork this repo
2. Configure a Genesys Cloud OAuth client with the **PKCE** grant and the `conversations`, `users:readonly`, `routing:readonly`, and `quality` scopes.
3. Add your exact GitHub Pages URL as an authorized redirect URI, including the trailing slash (for example, `https://kwrigley87.github.io/External-Interactions/`).
4. Set `CLIENT_ID`, `REDIRECT_URI`, and `REGION` in `script.js` to match your deployment and Genesys Cloud organization. PKCE uses the client ID and a browser-generated verifier.
5. Commit and push to trigger GitHub Pages. Open the app over HTTPS and complete sign-in in the same tab.

## Notes

- You must have access to Genesys Cloud and correct permissions
- Evaluation forms must be **published** to be used
- The app keeps the access token in memory. Reloading the page requires signing in again.
