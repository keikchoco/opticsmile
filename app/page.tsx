import Link from "next/link";

export default function HomePage() {
  return (
    <div className="bg-white text-slate-800">
      <nav className="bg-white shadow-sm fixed w-full z-50"></nav>

      <footer className="w-full h-20">
        <div className="">
          <p>
            &copy; {new Date().getFullYear()} OpticSmile Dental Clinic. All
            rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
