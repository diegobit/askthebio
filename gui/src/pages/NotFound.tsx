import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { AppBackdrop } from "@/components/AppBackdrop";
import notFoundImage from "@/assets/404.jpeg";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname
    );
  }, [location.pathname]);

  return (
    <main className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden px-6 py-10 text-center">
      <AppBackdrop />
      <div className="glass relative z-10 rounded-[2.2rem] p-3">
        <img src={notFoundImage} alt="A llama lost in a maze of books" className="w-full max-w-[21rem] rounded-[1.6rem] dark:brightness-[0.85]" />
      </div>
      <h1 className="relative z-10 mt-8 font-cursive text-5xl font-semibold text-ink md:text-6xl">Lost in the pages</h1>
      <p className="relative z-10 mt-3 font-serif text-xl text-ink">This one doesn&rsquo;t exist. The llama has looked everywhere.</p>
      <Link to="/" className="relative z-10 mt-7 inline-flex h-12 items-center rounded-full bg-night px-7 text-base font-medium text-on-night">Back to the chat</Link>
    </main>
  );
};

export default NotFound;
