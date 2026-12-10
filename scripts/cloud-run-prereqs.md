# Cloud Run one-time prerequisites (`tvc-int-demo-gen`)

`gcloud run deploy --source` in **asia-south1** needs a Docker Artifact Registry repo in that region.  
Deploy failed with `artifactregistry.repositories.create` denied for `aryan@tatvic.com`.

An **org admin** (once per project/region):

```bash
PROJECT_ID="tvc-int-demo-gen"
REGION="asia-south1"

gcloud artifacts repositories create cloud-run-source-deploy \
  --repository-format=docker \
  --location="$REGION" \
  --project="$PROJECT_ID"

# Let developers build + deploy (adjust principal as needed):
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="user:aryan@tatvic.com" \
  --role="roles/run.admin"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="user:aryan@tatvic.com" \
  --role="roles/artifactregistry.writer"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="user:aryan@tatvic.com" \
  --role="roles/cloudbuild.builds.editor"
```

Optional (only if you use a dedicated build SA — **not present today**):

```bash
# garage-build-sa@tvc-int-demo-gen.iam.gserviceaccount.com does NOT exist yet.
# Create it and grant roles/cloudbuild.builds.builder before passing --build-service-account.
```

## Deploy (after prereqs)

```bash
chmod +x scripts/deploy-cloud-run.sh
./scripts/deploy-cloud-run.sh
```

## Cost guardrails (demo ≤ ₹1,000)

- `--min-instances 0` — scales to zero when idle  
- `--max-instances 1` — caps concurrent billable instances  
- `512Mi` / `1` CPU — smallest practical for Next.js standalone  
- No `--min-instances 1` (would run 24/7)

## Public link

`deploy-cloud-run.sh` uses `--allow-unauthenticated` so anyone with the `*.run.app` URL can open the demo.  
If org policy blocks `allUsers`, use authenticated invoke or IAP instead.