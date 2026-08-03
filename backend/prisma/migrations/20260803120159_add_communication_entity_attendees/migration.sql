-- CreateTable
CREATE TABLE "_CommunicationEntityAttendees" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_CommunicationEntityAttendees_A_fkey" FOREIGN KEY ("A") REFERENCES "BusinessEntityAttendee" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_CommunicationEntityAttendees_B_fkey" FOREIGN KEY ("B") REFERENCES "Communication" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "_CommunicationEntityAttendees_AB_unique" ON "_CommunicationEntityAttendees"("A", "B");

-- CreateIndex
CREATE INDEX "_CommunicationEntityAttendees_B_index" ON "_CommunicationEntityAttendees"("B");
