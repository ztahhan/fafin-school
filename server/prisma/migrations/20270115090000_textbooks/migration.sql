-- CreateTable
CREATE TABLE "Textbook" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "grade" INTEGER NOT NULL,
    "subject" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "part" TEXT NOT NULL DEFAULT '',
    "order" INTEGER NOT NULL DEFAULT 0,
    "pages" INTEGER NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Textbook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TextbookPage" (
    "textbookId" TEXT NOT NULL,
    "no" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "TextbookPage_pkey" PRIMARY KEY ("textbookId","no")
);

-- CreateTable
CREATE TABLE "TextbookPermit" (
    "textbookId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "grantedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TextbookPermit_pkey" PRIMARY KEY ("textbookId","sectionId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Textbook_code_key" ON "Textbook"("code");

-- CreateIndex
CREATE INDEX "Textbook_grade_order_idx" ON "Textbook"("grade", "order");

-- CreateIndex
CREATE INDEX "TextbookPermit_sectionId_idx" ON "TextbookPermit"("sectionId");

-- AddForeignKey
ALTER TABLE "TextbookPage" ADD CONSTRAINT "TextbookPage_textbookId_fkey" FOREIGN KEY ("textbookId") REFERENCES "Textbook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TextbookPermit" ADD CONSTRAINT "TextbookPermit_textbookId_fkey" FOREIGN KEY ("textbookId") REFERENCES "Textbook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TextbookPermit" ADD CONSTRAINT "TextbookPermit_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- الصور مضغوطة أصلاً: بلا محاولة ضغط ثانية
ALTER TABLE "TextbookPage" ALTER COLUMN "data" SET STORAGE EXTERNAL;
