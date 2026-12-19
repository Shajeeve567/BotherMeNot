import { Footer } from "./Footer";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { Integrations } from "./Integrations";
import { Nav } from "./Nav";
import { SurfaceBackdrop } from "../../components/SurfaceBackdrop";
import styles from "./Landing.module.css";

export function Landing() {
  return (
    <div className={styles.frame} id="top">
      <title>Bother Me Not · See what’s important</title>
      <SurfaceBackdrop variant="signal" />
      <div aria-hidden="true" className={styles.rails} />
      <Nav />
      <main className={styles.main}>
        <Hero />
        <HowItWorks />
        <Integrations />
      </main>
      <Footer />
    </div>
  );
}
