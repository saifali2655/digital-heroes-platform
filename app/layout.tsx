import type { Metadata } from 'next'; import './globals.css'; import Header from '@/components/Header'; import Footer from '@/components/Footer';
export const metadata:Metadata={title:'Digital Heroes — Print Studio',description:'A modern web-to-print platform for custom print, design and production.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><Header/>{children}<Footer/></body></html>}
