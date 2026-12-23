/**
 * The server's messages in Georgian. The server writes them in English (problem(…) in pea_masters_backend/app), and they
 * reach t() as finished sentences: {1}, {2}… stand for what the server filled in. Names and dates stay as they are.
 * pea_masters_backend/tests/api/test_messages_georgian.py fails if a message of the server isn't here.
 */
import { MONTHS_KA } from "./dates"

export const SERVER: Record<string, string> = {
  // Signing in and permissions
  "Not signed in": "თქვენ არ ხართ ავტორიზებული.",
  "You don't have permission to do this.": "ამის უფლება არ გაქვთ.",
  "Organization not found.": "ორგანიზაცია ვერ მოიძებნა.",
  "This request came from another website, so PEA refused it.": "მოთხოვნა სხვა ვებსაიტიდან მოვიდა, ამიტომ PEA-მ უარყო.",
  "{1}. Please wait {2} minute{3} and try again.": "ძალიან ბევრი მცდელობაა. დაელოდეთ {2} წუთს და სცადეთ თავიდან.",

  // EVA, the assistant
  "EVA isn't switched on for you.": "EVA თქვენთვის ჩართული არ არის.",
  "EVA isn't connected to the AI service yet.": "EVA ჯერ არ არის დაკავშირებული AI სერვისთან.",
  "You've asked EVA {1} questions today, the daily limit. Ask again tomorrow.": "დღეს EVA-ს {1} კითხვა დაუსვით, რაც დღიური ლიმიტია. სცადეთ ხვალ.",
  "EVA has reached this month's limit for the university. It will be back next month.": "EVA-მ უნივერსიტეტის ამ თვის ლიმიტს მიაღწია. მომავალ თვეს ისევ ხელმისაწვდომი იქნება.",
  "EVA can't help with that request.": "EVA ამ მოთხოვნაში ვერ დაგეხმარებათ.",
  "EVA is busy right now. Please try again in a minute.": "EVA ახლა დაკავებულია. სცადეთ ერთ წუთში.",
  "EVA can't reach the AI service right now. Please try again later.": "EVA ახლა AI სერვისს ვერ უკავშირდება. სცადეთ მოგვიანებით.",
  "EVA had a problem answering. Please try again later.": "EVA-ს პასუხის გაცემისას შეფერხება შეექმნა. სცადეთ მოგვიანებით.",
  "the conversation must start and end with a question": "საუბარი კითხვით უნდა იწყებოდეს და მთავრდებოდეს",
  "questions and answers must take turns": "კითხვები და პასუხები ერთმანეთს უნდა მისდევდეს",

  // Written by the browser when the server gives no message of its own (lib/api.ts)
  "Your session has ended. Please sign in again.": "თქვენი სესია დასრულდა. შედით თავიდან.",
  "That's too large to send. Use a smaller file (at most 10 MB) and try again.": "გასაგზავნი ფაილი ძალიან დიდია. გამოიყენეთ უფრო პატარა (მაქსიმუმ 10 მბ) და სცადეთ თავიდან.",
  "The server had a problem. Please try again.": "სერვერზე შეფერხებაა. სცადეთ თავიდან.",
  "Can't reach the PEA server. Check your connection and try again.": "PEA-ს სერვერთან დაკავშირება ვერ მოხერხდა. შეამოწმეთ კავშირი და სცადეთ თავიდან.",
  "some fields are invalid": "ზოგი ველი არასწორია",

  // Evaluation periods and forms
  "Evaluation period not found.": "შეფასების პერიოდი ვერ მოიძებნა.",
  "There's already a period called “{1}”.": "პერიოდი სახელით „{1}“ უკვე არსებობს.",
  "The deadline can't be before the start": "ბოლო ვადა დაწყებაზე ადრე ვერ იქნება",
  "The last publication year can't be before the first": "პუბლიკაციების ბოლო წელი პირველზე ადრე ვერ იქნება",
  "Form not found.": "ფორმა ვერ მოიძებნა.",
  "The built-in form can't be changed. Make a copy of it and change the copy.": "ჩაშენებული ფორმის შეცვლა არ შეიძლება. შექმენით მისი ასლი და ასლი შეცვალეთ.",
  "You already have a form called “{1}”.": "ფორმა სახელით „{1}“ უკვე გაქვთ.",
  "Each part and each item needs its own id": "თითოეულ ნაწილსა და პუნქტს საკუთარი იდენტიფიკატორი სჭირდება",
  "A sub-item must come after the item it belongs to, in the same part": "ქვეპუნქტი იმავე ნაწილში, თავისი პუნქტის შემდეგ უნდა იყოს",
  "Sub-items can't have sub-items of their own": "ქვეპუნქტს საკუთარი ქვეპუნქტები ვერ ექნება",

  // Filling in a form
  "Evaluation not found.": "შეფასება ვერ მოიძებნა.",
  "Entry not found.": "ჩანაწერი ვერ მოიძებნა.",
  "The deadline has passed, so the form can't be changed. Contact your coordinator if something needs to change.": "ბოლო ვადა გავიდა, ამიტომ ფორმის შეცვლა აღარ შეიძლება. თუ ცვლილებაა საჭირო, დაუკავშირდით კოორდინატორს.",
  "This evaluation opens on {1}.": "ეს შეფასება გაიხსნება: {1}.",
  "Your evaluation has been approved, so it can't be changed any more.": "თქვენი შეფასება დამტკიცებულია, ამიტომ მისი შეცვლა აღარ შეიძლება.",
  "Your form is submitted. Use “Update submission” to change it.": "თქვენი ფორმა ჩაბარებულია. შესაცვლელად გამოიყენეთ „ჩაბარებულის განახლება“.",
  "This item counts at most {1} entries.": "ამ პუნქტში მაქსიმუმ {1} ჩანაწერი ითვლება.",
  "This item isn't on the form.": "ეს პუნქტი ფორმაში არ არის.",
  "Enter the points for this entry.": "მიუთითეთ ამ ჩანაწერის ქულა.",
  "Nothing has changed since you submitted.": "ჩაბარების შემდეგ არაფერი შეცვლილა.",
  "Add at least one entry before submitting.": "ჩაბარებამდე დაამატეთ ერთი ჩანაწერი მაინც.",
  "The form isn't submitted.": "ფორმა ჩაბარებული არ არის.",
  "There are no changes to discard.": "გასაუქმებელი ცვლილებები არ არის.",

  // Sending and reviewing
  "This period's deadline has passed.": "ამ პერიოდის ბოლო ვადა გავიდა.",
  "You can only send forms to the researchers you coordinate.": "ფორმების გაგზავნა მხოლოდ იმ მკვლევრებისთვის შეგიძლიათ, რომელთა კოორდინატორიც ხართ.",
  "They've started filling it in, so it can't be withdrawn.": "ფორმის შევსება უკვე დაწყებულია, ამიტომ მისი უკან გამოთხოვა აღარ შეიძლება.",
  "Nobody reviews their own evaluation.": "საკუთარ შეფასებას არავინ განიხილავს.",
  "This form hasn't been submitted yet.": "ეს ფორმა ჯერ არ ჩაბარებულა.",
  "This evaluation has already been approved.": "ეს შეფასება უკვე დამტკიცებულია.",
  "Say why it's rejected, so they know what to fix.": "მიუთითეთ უარყოფის მიზეზი, რომ მკვლევარმა იცოდეს, რა გაასწოროს.",
  "They're changing their form right now. Wait until they resubmit it.": "ფორმა ახლა იცვლება. დაელოდეთ, სანამ ხელახლა ჩააბარებენ.",
  "Say what needs to change, so they know what to do.": "მიუთითეთ, რა უნდა შეიცვალოს, რომ იცოდნენ, რა გააკეთონ.",
  "Approve or reject every entry first: {1} still {2} a decision.": "ჯერ ყველა ჩანაწერი დაამტკიცეთ ან უარყავით: გადასაწყვეტია კიდევ {1}.",
  "This entry has no DOI.": "ამ ჩანაწერს DOI არ აქვს.",
  "Pick a day after the period's own deadline ({1}).": "აირჩიეთ პერიოდის ბოლო ვადის ({1}) შემდეგი დღე.",
  "Only an approved evaluation can be reopened.": "ხელახლა მხოლოდ დამტკიცებული შეფასება იხსნება.",
  "Notification not found.": "შეტყობინება ვერ მოიძებნა.",

  // Identifiers, ORCID, Crossref and Web of Science
  "An ORCID iD looks like 0000-0002-1825-0097.": "ORCID iD ასე გამოიყურება: 0000-0002-1825-0097.",
  "This ORCID iD has a typo: its last character doesn't match the rest.": "ამ ORCID iD-ში შეცდომაა: ბოლო სიმბოლო დანარჩენს არ ემთხვევა.",
  "A ResearcherID looks like ABC-1234-2020.": "ResearcherID ასე გამოიყურება: ABC-1234-2020.",
  "A Scopus Author ID is a number of 8-12 digits.": "Scopus Author ID არის 8-12 ციფრიანი რიცხვი.",
  "Connect your ORCID iD on your profile first.": "ჯერ პროფილზე დააკავშირეთ თქვენი ORCID iD.",
  "Connect your ORCID iD by signing in to ORCID; it can't be typed in.": "ORCID iD დააკავშირეთ ORCID-ში შესვლით; მისი ხელით ჩაწერა არ შეიძლება.",
  "ORCID isn't set up on this server yet.": "ORCID ამ სერვერზე ჯერ არ არის ჩართული.",
  "ORCID has no record {1}. Check the iD on your profile.": "ORCID-ში ჩანაწერი {1} არ არსებობს. შეამოწმეთ iD პროფილზე.",
  "ORCID couldn't be reached. Try again later.": "ORCID-თან დაკავშირება ვერ მოხერხდა. სცადეთ მოგვიანებით.",
  "That isn't a DOI. A DOI looks like 10.1038/nature14539.": "ეს არ არის DOI. DOI ასე გამოიყურება: 10.1038/nature14539.",
  "Crossref couldn't be reached. Try again later.": "Crossref-თან დაკავშირება ვერ მოხერხდა. სცადეთ მოგვიანებით.",
  "Web of Science checks aren't set up on this server yet.": "Web of Science-ის შემოწმება ამ სერვერზე ჯერ არ არის გამართული.",
  "Web of Science is busy right now. Try again in a minute.": "Web of Science ახლა დატვირთულია. სცადეთ ერთ წუთში.",
  "PEA's Web of Science access isn't working. Tell an admin.": "PEA-ს წვდომა Web of Science-ზე არ მუშაობს. შეატყობინეთ ადმინისტრატორს.",
  "Web of Science couldn't be reached. Try again later.": "Web of Science-თან დაკავშირება ვერ მოხერხდა. სცადეთ მოგვიანებით.",
  "Add your Web of Science ResearcherID or ORCID iD to your profile first.": "ჯერ პროფილზე დაამატეთ Web of Science ResearcherID ან ORCID iD.",
  "An ISSN looks like 0028-0836.": "ISSN ასე გამოიყურება: 0028-0836.",
  "The first year must come before the last.": "პირველი წელი ბოლოზე ადრე უნდა იყოს.",

  // People, faculties and departments
  "This person isn't part of the organization.": "ეს პირი ორგანიზაციის წევრი არ არის.",
  "Coordinators can only manage Researchers. Ask an Admin.": "კოორდინატორებს მხოლოდ მკვლევრების მართვა შეუძლიათ. მიმართეთ ადმინისტრატორს.",
  "This is the organization's only Admin. Make someone else an Admin first.": "ეს ორგანიზაციის ერთადერთი ადმინისტრატორია. ჯერ სხვა დანიშნეთ ადმინისტრატორად.",
  "Choose their department first: the academic position is held in a department.": "ჯერ აირჩიეთ დეპარტამენტი: აკადემიური თანამდებობა დეპარტამენტს უკავშირდება.",
  "Choose the department this Coordinator is responsible for.": "აირჩიეთ დეპარტამენტი, რომელზეც ეს კოორდინატორი პასუხისმგებელია.",
  "Use an address from the organization's domain ({1}).": "გამოიყენეთ ორგანიზაციის დომენის მისამართი ({1}).",
  "This isn't a valid email address.": "ელფოსტის მისამართი არასწორია.",
  "This email is in the list more than once.": "ეს ელფოსტა სიაში რამდენჯერმეა.",
  "A name can't start with =, +, - or @ (that's how spreadsheet formulas start).": "სახელი ვერ დაიწყება სიმბოლოებით =, +, - ან @ (ასე ცხრილის ფორმულები იწყება).",
  "Choose at least one role.": "აირჩიეთ მინიმუმ ერთი როლი.",
  "A Coordinator needs the department they coordinate.": "კოორდინატორს უნდა ჰქონდეს დეპარტამენტი, რომლის კოორდინატორიც არის.",
  "Nobody with this email is registered{1}.": "ამ ელფოსტით არავინაა რეგისტრირებული{1}.",
  "You can't deactivate your own account.": "საკუთარი ანგარიშის გათიშვა შეუძლებელია.",
  "This person is already deactivated.": "ეს პირი უკვე გათიშულია.",
  "This person is already active.": "ეს პირი უკვე აქტიურია.",
  "{1} already has a Coordinator: {2}. Remove their Coordinator role first.": "დეპარტამენტს „{1}“ უკვე ჰყავს კოორდინატორი: {2}. ჯერ მოუხსენით კოორდინატორის როლი.",
  "Someone else changed this at the same time. Reload the page and try again.": "ეს ამავე დროს სხვამ შეცვალა. განაახლეთ გვერდი და სცადეთ თავიდან.",
  "Coordinators can register Researchers only. Ask an Admin for other roles.": "კოორდინატორებს მხოლოდ მკვლევრების რეგისტრაცია შეუძლიათ. სხვა როლებისთვის მიმართეთ ადმინისტრატორს.",
  "You can register Researchers in your own department only.": "მკვლევრების რეგისტრაცია მხოლოდ თქვენს დეპარტამენტში შეგიძლიათ.",
  "Only Admins set academic positions.": "აკადემიურ თანამდებობას მხოლოდ ადმინისტრატორი ანიჭებს.",
  "Only Admins can move people to another department.": "სხვა დეპარტამენტში გადაყვანა მხოლოდ ადმინისტრატორს შეუძლია.",
  "Enter their name: it can't be worked out from this email address.": "მიუთითეთ სახელი: ამ ელფოსტიდან მისი დადგენა შეუძლებელია.",
  "{1} is already registered here.": "{1} აქ უკვე რეგისტრირებულია.",
  "This row clashes with another one in the list.": "ეს სტრიქონი სიის სხვა სტრიქონს ეწინააღმდეგება.",
  "That academic position doesn't exist.": "ასეთი აკადემიური თანამდებობა არ არსებობს.",
  "The position “{1}” already exists.": "თანამდებობა „{1}“ უკვე არსებობს.",
  "A faculty isn't inside another unit.": "ფაკულტეტი სხვა ერთეულში ვერ იქნება.",
  "That {1} doesn't exist.": "არ არსებობს: {1}.",
  "Choose a {1}, not a {2}.": "აირჩიეთ {1} და არა {2}.",
  "A {1} named “{2}” already exists{3}.": "{1} სახელით „{2}“ უკვე არსებობს{3}.",
  "Choose the faculty this department belongs to.": "აირჩიეთ ფაკულტეტი, რომელსაც ეს დეპარტამენტი ეკუთვნის.",
  "That faculty or department doesn't exist.": "ასეთი ფაკულტეტი ან დეპარტამენტი არ არსებობს.",

  // Profile
  "That profile section doesn't exist.": "პროფილის ასეთი სექცია არ არსებობს.",
  "Too many fields.": "ძალიან ბევრი ველია.",
  "Unknown field “{1}”.": "უცნობი ველი: „{1}“.",
  "“{1}” can be at most {2} characters.": "ველი „{1}“ მაქსიმუმ {2} სიმბოლო შეიძლება იყოს.",
  "“{1}” must be a web address starting with https://": "ველი „{1}“ უნდა იყოს ვებმისამართი, რომელიც იწყება https://-ით",
  "Fill in {1}.": "შეავსეთ: {1}.",
  "One of the documents doesn't exist.": "ერთ-ერთი დოკუმენტი არ არსებობს.",
  "Only Languages is saved as a whole.": "მთლიანად მხოლოდ ენები ინახება.",
  "Documents can be at most 10 MB.": "დოკუმენტი მაქსიმუმ 10 მბ შეიძლება იყოს.",
  "Upload a PDF, JPG or PNG file.": "ატვირთეთ PDF, JPG ან PNG ფაილი.",
  "Keywords can be at most 120 characters.": "საკვანძო სიტყვა მაქსიმუმ 120 სიმბოლო შეიძლება იყოს.",
  "Course names can be at most 200 characters.": "კურსის სახელწოდება მაქსიმუმ 200 სიმბოლო შეიძლება იყოს.",
  "Paste the address of your page on {1}.": "ჩასვით თქვენი გვერდის მისამართი საიტიდან {1}.",
  "There's no page at that address.": "ამ მისამართზე გვერდი არ არის.",
  "That page belongs to {1}, not to you.": "ეს გვერდი ეკუთვნის {1}-ს და არა თქვენ.",
  "The faculty site couldn't be reached. Try again later.": "აკადემიური პერსონალის საიტთან დაკავშირება ვერ მოხერხდა. სცადეთ მოგვიანებით.",
  "No page with your email was found. Paste the address of your page.": "თქვენი ელფოსტით გვერდი ვერ მოიძებნა. ჩასვით თქვენი გვერდის მისამართი.",
  "Only photos from the faculty site can be used.": "შეიძლება მხოლოდ აკადემიური პერსონალის საიტის ფოტოს გამოყენება.",
  "Biography languages are {1}.": "ბიოგრაფიის ენებია: {1}.",
  "The biography is too large. Use fewer or smaller images.": "ბიოგრაფია ძალიან დიდია. გამოიყენეთ ნაკლები ან უფრო პატარა სურათები.",
  "The biography can be at most {1} characters.": "ბიოგრაფია მაქსიმუმ {1} სიმბოლო შეიძლება იყოს.",
  "Use a JPG or PNG image.": "გამოიყენეთ JPG ან PNG სურათი.",
  "This file isn't a JPG or PNG image.": "ეს ფაილი JPG ან PNG სურათი არ არის.",
  "The photo is {1}×{2} px. Use one at least {3}×{4} px.": "ფოტო {1}×{2} პიქსელია. გამოიყენეთ მინიმუმ {3}×{4} პიქსელის.",
  "The photo must be 5 MB or smaller.": "ფოტო არ უნდა აღემატებოდეს 5 მბ-ს.",
  "The file is empty.": "ფაილი ცარიელია.",
  "File not found.": "ფაილი ვერ მოიძებნა.",
  "Research output not found.": "კვლევის შედეგი ვერ მოიძებნა.",
  "This is already on your profile.": "ეს უკვე არის თქვენს პროფილზე.",
  "Another output on your profile has this DOI or title.": "თქვენს პროფილზე სხვა შედეგს უკვე აქვს ეს DOI ან სათაური.",
  "A {1} can be: {2}": "დასაშვები სახეებია: {2} ({1})",
  "Status can be: {1}": "დასაშვები სტატუსებია: {1}",
  "The link must start with http:// or https://": "ბმული უნდა იწყებოდეს http:// ან https://-ით",

  // Statistics
  "Choose variables from the list.": "აირჩიეთ ცვლადები სიიდან.",
  "Choose two different variables.": "აირჩიეთ ორი სხვადასხვა ცვლადი.",
  "{1} has values below zero, which have no logarithm.": "ცვლადს „{1}“ ნულზე ნაკლები მნიშვნელობები აქვს, რომელთა ლოგარითმი არ არსებობს.",
  "That person isn't in this evaluation set.": "ეს თანამშრომელი არჩეულ შეფასებებში არ არის.",
  "Choose at least {1} numbers that aren't the same for everyone.": "აირჩიეთ მინიმუმ {1} რიცხვი, რომელიც ყველასთვის ერთნაირი არ არის.",
  "Only {1} people have all these values; at least {2} are needed.": "ყველა ეს მნიშვნელობა მხოლოდ {1} თანამშრომელს აქვს; საჭიროა მინიმუმ {2}.",
  "Only {1} people have all these values; with {2} things to estimate, at least {3} are needed.": "ყველა ეს მნიშვნელობა მხოლოდ {1} თანამშრომელს აქვს; {2} შესაფასებელი სიდიდისთვის საჭიროა მინიმუმ {3}.",
  "The value to explain is the same for everyone.": "ასახსნელი მნიშვნელობა ყველასთვის ერთნაირია.",
  "Choose something that can explain the value: these are the same for everyone.": "აირჩიეთ ისეთი ცვლადი, რომელიც მნიშვნელობას ახსნის: ესენი ყველასთვის ერთნაირია.",
  "Both categories need at least two groups.": "ორივე კატეგორიას მინიმუმ ორი ჯგუფი სჭირდება.",
  "Choose categories with at most 8 groups each.": "აირჩიეთ კატეგორიები, რომლებშიც მაქსიმუმ 8 ჯგუფია.",
  "Too few people, or everyone has the same value.": "თანამშრომლები ძალიან ცოტაა, ან ყველას ერთი და იგივე მნიშვნელობა აქვს.",
  "Too few people for this many combinations of groups.": "ჯგუფების ამდენი კომბინაციისთვის თანამშრომლები ძალიან ცოტაა.",
  "These people can't be split into that many groups.": "ამ თანამშრომლების ამდენ ჯგუფად დაყოფა შეუძლებელია.",
  "This method needs numbers only.": "ამ მეთოდს მხოლოდ რიცხვები სჭირდება.",
  "Choose the number to explain, different from the others.": "აირჩიეთ ასახსნელი რიცხვი, დანარჩენებისგან განსხვავებული.",
  "Choose two different categories.": "აირჩიეთ ორი სხვადასხვა კატეგორია.",
  "Nobody has all these values.": "ყველა ეს მნიშვნელობა არავის აქვს.",
  "Choose a number that both periods have.": "აირჩიეთ რიცხვი, რომელიც ორივე პერიოდშია.",
  "Choose two different periods.": "აირჩიეთ ორი სხვადასხვა პერიოდი.",
  "Report not found.": "ანგარიში ვერ მოიძებნა.",
  "Only the person who made this report can change it. Make a copy to change it yourself.": "ანგარიშის შეცვლა მხოლოდ მის ავტორს შეუძლია. თუ გსურთ შეცვლა, შექმენით ასლი.",
  "You have {1} reports, the most one person keeps. Delete one first.": "თქვენ გაქვთ {1} ანგარიში, რაც მაქსიმუმია. ჯერ წაშალეთ ერთი.",
  "A share needs its condition": "წილს პირობა სჭირდება",
  "Choose the number to work out": "აირჩიეთ გამოსათვლელი რიცხვი",
  "A two-variable analysis needs both variables": "ორი ცვლადის ანალიზს ორივე ცვლადი სჭირდება",
  "An analysis of several variables needs its method and variables": "რამდენიმე ცვლადის ანალიზს მეთოდი და ცვლადები სჭირდება",
  "A comparison needs the other period and its form": "შედარებას მეორე პერიოდი და მისი ფორმა სჭირდება",
  "A visual doesn't fit on the page": "ვიზუალი გვერდზე ვერ ეტევა",
  "A section or analysis needs what it shows": "სექციას ან ანალიზს მითითება სჭირდება, რას აჩვენებს",
  "Unknown plot": "უცნობი დიაგრამა",
  "Two parts of the report have the same id": "ანგარიშის ორ ნაწილს ერთნაირი იდენტიფიკატორი აქვს",

  // A box that isn't filled in as it should be (the server's checks of what is sent)
  "Field required": "სავალდებულო ველი შეუვსებელია",
  "String should have at least {1} character": "საჭიროა მინიმუმ {1} სიმბოლო",
  "String should have at least {1} characters": "საჭიროა მინიმუმ {1} სიმბოლო",
  "String should have at most {1} character": "დასაშვებია მაქსიმუმ {1} სიმბოლო",
  "String should have at most {1} characters": "დასაშვებია მაქსიმუმ {1} სიმბოლო",
  "Input should be greater than or equal to {1}": "უნდა იყოს მინიმუმ {1}",
  "Input should be less than or equal to {1}": "უნდა იყოს მაქსიმუმ {1}",
  "Input should be greater than {1}": "უნდა იყოს {1}-ზე მეტი",
  "Input should be less than {1}": "უნდა იყოს {1}-ზე ნაკლები",
  "value is not a valid email address: {1}": "ელფოსტის მისამართი არასწორია",
  "Input should be {1}": "მნიშვნელობა არასწორია",
}

/** What the server puts into its messages, when it's one of its own words */
const FILLED: Record<string, string> = {
  faculty: "ფაკულტეტი", department: "დეპარტამენტი", unit: "ერთეული", " in this faculty": " ამ ფაკულტეტში", " in your department": " თქვენს დეპარტამენტში",
  publication: "პუბლიკაცია", dataset: "მონაცემთა ნაკრები", software: "პროგრამა",
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const filled = (text: string) => (Object.hasOwn(FILLED, text) ? FILLED[text]
  : text.replace(/^(\d+) (\w{3})\w* (\d{4})$/, (whole, d: string, m: string, y: string) => (MONTHS.includes(m) ? `${d} ${MONTHS_KA[MONTHS.indexOf(m)]} ${y}` : whole)))

const patterns = Object.entries(SERVER).filter(([en]) => en.includes("{")).map(([en, ka]) =>
  [new RegExp(`^${en.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "([\\s\\S]*?)")}$`), ka] as const)

const one = (text: string): string => {
  if (Object.hasOwn(SERVER, text)) return SERVER[text]
  for (const [pattern, ka] of patterns) {
    const found = pattern.exec(text)
    if (found) return ka.replace(/\{(\d)\}/g, (_, n: string) => filled(found[Number(n)]))
  }
  return text
}

/** A message of the server in Georgian; what isn't known stays English */
export function serverMessage(text: string): string {
  const form = /^Please check the form: ([\s\S]+)\.$/.exec(text)
  return form ? `შეამოწმეთ ფორმა: ${form[1].split("; ").map(one).join("; ")}.` : one(text)
}
