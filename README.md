# LeaseTrackr

California SUV lease deal tracker with true cost of ownership analysis.

## Features

- **Three pricing views:** Sticker price, effective monthly (with tax + DAS), true cost of ownership (lease + fuel + maintenance)
- **70+ vehicles** from 13 brokers on Leasehackr California marketplace
- **Price history** with 60-day trend charts
- **Vehicle detail** with all broker deals and similar-car comparison
- **Filters** by powertrain (EV/Gas/Hybrid), vehicle class, and search

## Data

Updated daily at 9am PT via automated scrape of the Leasehackr forum API.

- `data/deals-latest.json` — today's deals
- `data/history.json` — price history (best deal per vehicle per day)
- `data/vehicles.json` — static vehicle specs

## Cost assumptions (El Cerrito, CA)

- Sales tax: 10.75%
- Electricity: $0.28/kWh (PG&E EV2-A off-peak)
- Gas: $5.90/gal (CA average, April 2026)
- Annual mileage: 7,500 miles

## Setup

```bash
gh auth login              # if not already authenticated
gh repo create leasetrackr --public --source=. --push
```

Then enable GitHub Pages: Settings → Pages → Source: main / root.
