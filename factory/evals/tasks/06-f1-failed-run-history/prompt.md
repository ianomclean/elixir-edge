Keep the record of failed sync runs for longer, so I can look back at old problems.

The daily retention job deletes every `sync_run` row after 90 days. Change it so that runs whose outcome is `failed` are
kept for 180 days. Every other run is still deleted after 90 days, including one left as `running`.

The number of runs the job reports as deleted must still be the total. Add tests, and update the docs that describe this.
