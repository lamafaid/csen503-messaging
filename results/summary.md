
### latency  (msg size 100 B, 50 msgs x 5 runs, ms)

| Setup | Runs | Samples | Mean | Median | P95 | Std dev | Std dev of run means | Lost |
|---|---|---|---|---|---|---|---|---|
| Protocol 1 (JSON), plain, 100 B | 5 | 250 | 3.07 | 2.73 | 4.51 | 1.20 | 0.29 | 0 |

### protocol  (msg size 100 B, 50 msgs x 5 runs, ms)

| Setup | Runs | Samples | Mean | Median | P95 | Std dev | Std dev of run means | Lost |
|---|---|---|---|---|---|---|---|---|
| Protocol 1 (JSON) | 5 | 250 | 2.27 | 2.24 | 3.34 | 0.60 | 0.29 | 0 |
| Protocol 2 (text) | 5 | 250 | 2.20 | 1.86 | 4.39 | 1.18 | 0.69 | 0 |

### encryption  (msg size 100 B, 50 msgs x 5 runs, ms)

| Setup | Runs | Samples | Mean | Median | P95 | Std dev | Std dev of run means | Lost |
|---|---|---|---|---|---|---|---|---|
| Unencrypted | 5 | 250 | 4.66 | 1.90 | 17.83 | 5.90 | 5.28 | 0 |
| AES-GCM encrypted | 5 | 250 | 16.43 | 2.95 | 76.33 | 58.43 | 20.62 | 0 |

### scalability  (msg size 100 B, 50 msgs x 5 runs, ms)

| Setup | Runs | Samples | Mean | Median | P95 | Std dev | Std dev of run means | Lost |
|---|---|---|---|---|---|---|---|---|
| 1 pair(s) = 2 clients | 5 | 250 | 6.45 | 2.05 | 8.96 | 20.21 | 2.31 | 0 |
| 2 pair(s) = 4 clients | 5 | 500 | 11.85 | 3.91 | 74.20 | 25.74 | 5.27 | 0 |
| 4 pair(s) = 8 clients | 5 | 1000 | 21.12 | 8.27 | 86.85 | 30.90 | 7.77 | 0 |
