import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import { FiArrowRight, FiLogIn } from "react-icons/fi";
import "./welcome.css";

const MotionLink = motion.create(Link);

function Welcome() {
  const shouldReduceMotion = useReducedMotion();
  const [imageReady, setImageReady] = useState(false);

  const revealImage = async (event) => {
    const image = event.currentTarget;

    try {
      await image.decode();
    } catch {
      // The load event already confirms that the photo is ready to reveal.
    }

    setImageReady(true);
  };

  return (
    <main
      className="welcome-page welcome-page-minimal"
      data-image-ready={imageReady}
      aria-label="Transpory"
      dir="ltr"
    >
      <img
        className="welcome-minimal-photo"
        src="/welcome-school-bus.png"
        alt="Children arriving at school with yellow school buses"
        decoding="async"
        fetchPriority="high"
        onLoad={revealImage}
      />
      <div className="welcome-button-shade" aria-hidden="true" />
      <MotionLink
        className="welcome-signin-premium"
        to="/choose-role"
        initial={shouldReduceMotion ? false : { opacity: 0, y: 18, scale: 0.97 }}
        animate={imageReady ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 18, scale: 0.97 }}
        transition={{
          duration: shouldReduceMotion ? 0 : 0.58,
          delay: shouldReduceMotion ? 0 : 0.28,
          ease: [0.16, 1, 0.3, 1],
        }}
        whileHover={shouldReduceMotion ? undefined : { y: -3 }}
        whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
      >
        <FiLogIn aria-hidden="true" />
        <span>Sign In</span>
        <FiArrowRight className="welcome-signin-arrow" aria-hidden="true" />
      </MotionLink>
    </main>
  );
}

export default Welcome;
