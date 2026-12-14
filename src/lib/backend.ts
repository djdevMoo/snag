import { invoke } from "@tauri-apps/api/core";
import type { EnvInfo, Job, ResolveResult } from "./types";

export const backend = {
  environment: () => invoke<EnvInfo>("get_environment"),
  resolve: (url: string, cookies: string) => invoke<ResolveResult>("resolve", { url, cookies }),
  start: (job: Job) =>
    invoke("start_job", {
      spec: { id: job.id, url: job.url, ...job.preset, subdir: job.preset.subdir ?? null },
    }),
  cancel: (id: number) => invoke("cancel_job", { id }),
  updateEngine: () => invoke<string>("update_engine"),
  pathsExist: (paths: string[]) => invoke<boolean[]>("paths_exist", { paths }),
  open: (path: string) => invoke("open_path", { path }),
  reveal: (path: string) => invoke("reveal_path", { path }),
  openFolder: (path: string) => invoke("open_folder", { path }),
};
