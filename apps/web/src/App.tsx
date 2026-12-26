import { Layout } from "./components/Layout";
import { SystemStatus } from "./components/SystemStatus";
import { TodayScreen } from "./components/today/TodayScreen";

export function App() {
  return (
    <Layout>
      <div className="flex flex-col gap-4">
        <TodayScreen />
        <SystemStatus />
      </div>
    </Layout>
  );
}
